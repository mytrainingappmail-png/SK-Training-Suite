// Reading and applying a course's "test rules for all chapters" (Supabase only).

import { supabase } from '../../lib/supabase';
import { FINAL_TEST_ORDER, NO_RULES, assessmentPatch, cleanRules } from '../../utils/courseTestRules';
import type { CourseTestRules } from '../../utils/courseTestRules';

export interface CourseTest {
  lessonId: string;
  assessmentId: string;
  lessonTitle: string;
  lessonType: string;
  required: boolean;
  mustPass: boolean;
  attempts: number;
  minutes: number;
  passPercent: number;
  questions: number;
}

export interface CourseTestSetup { rules: CourseTestRules | null; lock: boolean; tests: CourseTest[] }

interface Row {
  lessons: {
    id: string; lesson_title: string; lesson_type: string; display_order: number | null; test_required: boolean | null;
    assessments: AssessmentRow | AssessmentRow[] | null;
  }[] | null;
}
interface AssessmentRow { id: string; must_pass: boolean | null; maximum_attempts: number | null; duration_minutes: number | null; passing_percentage: number | null }

/** Ids of the tests that have at least one question. */
async function questionCounts(ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const PAGE = 1000;
  for (let from = 0; ids.length > 0; from += PAGE) {
    const { data, error } = await supabase.from('question_bank').select('assessment_id').in('assessment_id', ids).eq('active', true).order('id').range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const q of (data ?? []) as { assessment_id: string }[]) counts.set(q.assessment_id, (counts.get(q.assessment_id) ?? 0) + 1);
    if (!data || data.length < PAGE) break;
  }
  return counts;
}

export async function loadCourseTestSetup(courseId: string): Promise<CourseTestSetup> {
  const [course, modules] = await Promise.all([
    supabase.from('courses').select('test_rules, test_compulsory_after_module').eq('id', courseId).single(),
    supabase.from('modules').select('module_order, lessons(id, lesson_title, lesson_type, display_order, test_required, assessments(id, must_pass, maximum_attempts, duration_minutes, passing_percentage))').eq('course_id', courseId).order('module_order'),
  ]);
  if (course.error) throw new Error(course.error.message);
  if (modules.error) throw new Error(modules.error.message);

  const tests: Omit<CourseTest, 'questions'>[] = [];
  for (const m of (modules.data ?? []) as unknown as Row[]) {
    for (const l of [...(m.lessons ?? [])].sort((a, b) => (a.display_order ?? 1) - (b.display_order ?? 1))) {
      const a = Array.isArray(l.assessments) ? l.assessments[0] : l.assessments;
      if (!a || (l.lesson_type === 'quiz' && (l.display_order ?? 1) >= FINAL_TEST_ORDER)) continue;
      tests.push({
        lessonId: l.id, assessmentId: a.id, lessonTitle: l.lesson_title, lessonType: l.lesson_type, required: l.test_required !== false, mustPass: !!a.must_pass,
        attempts: a.maximum_attempts ?? 1, minutes: a.duration_minutes ?? 0, passPercent: a.passing_percentage ?? 0,
      });
    }
  }
  const counts = await questionCounts(tests.map((t) => t.assessmentId));
  const stored = (course.data as { test_rules?: unknown; test_compulsory_after_module?: boolean | null });
  return {
    rules: stored.test_rules ? cleanRules(stored.test_rules) : null,
    lock: !!stored.test_compulsory_after_module,
    tests: tests.map((t) => ({ ...t, questions: counts.get(t.assessmentId) ?? 0 })),
  };
}

/** The course's stored rules, for a test being added now. Never fails: without rules the usual defaults are used. */
export async function getCourseTestRules(courseId: string): Promise<CourseTestRules> {
  const { data, error } = await supabase.from('courses').select('test_rules').eq('id', courseId).maybeSingle();
  if (error || !data) return NO_RULES;
  return cleanRules((data as { test_rules?: unknown }).test_rules);
}

/** A database rule can silently change nothing, so the number of rows really changed is checked. */
function allChanged(changed: unknown[] | null, expected: number, what: string): void {
  if ((changed?.length ?? 0) < expected) throw new Error(`Only ${changed?.length ?? 0} of ${expected} ${what} could be changed. Check that your role may edit this course.`);
}

/**
 * The chapter-lock switch of the course list. ON also makes every chapter test compulsory; attempts, time and pass mark of
 * each test are left alone. OFF must really open the course, so a separate test lesson (which can also lock on its own
 * through "must pass") stops being compulsory too.
 */
export async function setCourseTestLock(courseId: string, lock: boolean, setup: CourseTestSetup): Promise<void> {
  const changing = lock ? setup.tests : setup.tests.filter((t) => t.lessonType === 'quiz' && t.mustPass);
  if (changing.length > 0) {
    const { data, error } = await supabase.from('assessments').update({ must_pass: lock }).in('id', changing.map((t) => t.assessmentId)).select('id');
    if (error) throw new Error(error.message);
    allChanged(data, changing.length, 'tests');
  }
  if (lock && setup.tests.length > 0) {
    const { data, error } = await supabase.from('lessons').update({ test_required: true }).in('id', setup.tests.map((t) => t.lessonId)).select('id');
    if (error) throw new Error(error.message);
    allChanged(data, setup.tests.length, 'lessons');
  }
  const rules = lock ? { test_rules: { ...(setup.rules ?? NO_RULES), required: true } } : {};
  const { data, error } = await supabase.from('courses').update({ ...rules, test_compulsory_after_module: lock }).eq('id', courseId).select('id');
  if (error) throw new Error(error.message);
  allChanged(data, 1, 'course');
}

export async function applyCourseTestRules(courseId: string, rules: CourseTestRules, lock: boolean, tests: CourseTest[]): Promise<void> {
  const patch = assessmentPatch(rules);
  if (tests.length > 0 && Object.keys(patch).length > 0) {
    const { data, error } = await supabase.from('assessments').update(patch).in('id', tests.map((t) => t.assessmentId)).select('id');
    if (error) throw new Error(error.message);
    allChanged(data, tests.length, 'tests');
  }
  if (tests.length > 0 && rules.required !== null) {
    const { data, error } = await supabase.from('lessons').update({ test_required: rules.required }).in('id', tests.map((t) => t.lessonId)).select('id');
    if (error) throw new Error(error.message);
    allChanged(data, tests.length, 'lessons');
  }
  // the lock is switched on last, so it never stands over tests that could not be set up
  const { data, error } = await supabase.from('courses').update({ test_rules: rules, test_compulsory_after_module: lock }).eq('id', courseId).select('id');
  if (error) throw new Error(error.message);
  allChanged(data, 1, 'course');
}
