// Finds today's reading for the signed-in employee among their unfinished courses: the one they read most recently first.

import { supabase } from '../../lib/supabase';
import { loadPlatformText } from '../platformTexts/platformTextService';
import { wordsPerMinute } from '../../utils/readingTime';
import { pickFromCourse } from './dailyPick';
import type { Pick, PickLesson } from './dailyPick';

export interface DailyCourse { enrollmentId: string; courseId: string; courseName: string; status: string; completionPercentage: number }
export type DailyReading = Pick & { enrollmentId: string; courseName: string };

interface Row { id: string; lesson_title: string; lesson_type: string; content: string | null; parts: unknown; duration_minutes: number | null; duration_manual: boolean | null; display_order: number | null; active: boolean | null; assessments: { must_pass: boolean | null } | { must_pass: boolean | null }[] | null }

export async function loadDailyReading(courses: DailyCourse[]): Promise<DailyReading | null> {
  const open = courses.filter((c) => c.status !== 'COMPLETED' && c.status !== 'CANCELLED');
  if (open.length === 0) return null;

  // newest first
  const { data: readRows } = await supabase.from('reading_progress').select('content_key, part_id').like('content_key', 'lesson:%').order('read_at', { ascending: false }).limit(1000);
  const read = new Map<string, Set<string>>();
  for (const r of (readRows ?? []) as { content_key: string; part_id: string }[]) {
    const lessonId = r.content_key.slice('lesson:'.length);
    read.set(lessonId, (read.get(lessonId) ?? new Set()).add(r.part_id));
  }

  // which course was read last
  let lastCourse = '';
  const newest = [...read.keys()][0];
  if (newest) {
    const { data } = await supabase.from('lessons').select('modules(course_id)').eq('id', newest).maybeSingle();
    const mod = (data as { modules?: { course_id: string } | { course_id: string }[] } | null)?.modules;
    lastCourse = (Array.isArray(mod) ? mod[0]?.course_id : mod?.course_id) ?? '';
  }
  const ordered = [...open].sort((a, b) => Number(b.courseId === lastCourse) - Number(a.courseId === lastCourse) || b.completionPercentage - a.completionPercentage);
  const wpm = wordsPerMinute(await loadPlatformText('reading_words_per_minute'));

  for (const course of ordered.slice(0, 3)) {
    const [{ data: modules }, { data: done }, { data: rules }] = await Promise.all([
      supabase.from('modules')
        .select('module_order, active, lessons(id, lesson_title, lesson_type, content, parts, duration_minutes, duration_manual, display_order, active, assessments(must_pass))')
        .eq('course_id', course.courseId),
      supabase.from('lesson_progress').select('lesson_id').eq('enrollment_id', course.enrollmentId),
      supabase.from('courses').select('require_completion_before_next, test_compulsory_after_module').eq('id', course.courseId).maybeSingle(),
    ]);
    const rule = rules as { require_completion_before_next?: boolean; test_compulsory_after_module?: boolean } | null;
    const allTestsBlock = !!rule?.require_completion_before_next || !!rule?.test_compulsory_after_module;
    const lessons: PickLesson[] = ((modules ?? []) as { module_order: number | null; active: boolean | null; lessons: Row[] | null }[])
      .filter((m) => m.active !== false)
      .sort((a, b) => (a.module_order ?? 1) - (b.module_order ?? 1))
      .flatMap((m) => (m.lessons ?? []).filter((l) => l.active !== false).sort((a, b) => (a.display_order ?? 1) - (b.display_order ?? 1)))
      .map((l) => ({ id: l.id, title: l.lesson_title, type: l.lesson_type, content: l.content ?? '', parts: l.parts, minutes: l.duration_minutes ?? 0, manual: !!l.duration_manual, blocks: allTestsBlock || !!(Array.isArray(l.assessments) ? l.assessments[0] : l.assessments)?.must_pass }));
    const pick = pickFromCourse(lessons, new Set(((done ?? []) as { lesson_id: string }[]).map((d) => d.lesson_id)), read, wpm);
    if (pick) return { ...pick, enrollmentId: course.enrollmentId, courseName: course.courseName };
  }
  return null;
}
