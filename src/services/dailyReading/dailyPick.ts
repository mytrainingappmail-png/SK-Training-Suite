// What the "Today's 5 minutes" card should offer in one course: the next lesson that is not finished (in course order, so it
// is never a locked one), and inside it the next part that has not been read.

import { readingHtmls, resolveParts } from '../../types/sectionParts';
import { autoMinutes, shareOfMinutes } from '../../utils/readingTime';

export interface PickLesson {
  id: string;
  title: string;
  type: string;
  content: string;
  parts: unknown;
  minutes: number;
  manual: boolean;
  /** A test that has to be passed before anything after it opens. */
  blocks?: boolean;
}

export interface Pick {
  lessonId: string;
  lessonTitle: string;
  /** Set when the card should open one particular part. */
  partId?: string;
  partLabel?: string;
  minutes: number | null;
  /** false = nothing of this lesson has been read yet. */
  started: boolean;
}

/** `lessons` in course order; `read` = part ids already read, per lesson id. null = nothing to offer (done, or a test is next). */
export function pickFromCourse(lessons: PickLesson[], completed: Set<string>, read: Map<string, Set<string>>, wpm: number): Pick | null {
  // an optional test is simply stepped over; a compulsory one that is still open ends the search
  const lesson = lessons.find((l) => !completed.has(l.id) && (l.type !== 'quiz' || l.blocks));
  if (!lesson || lesson.type === 'quiz') return null;
  const isText = lesson.type === 'text';
  const timed = isText && !lesson.manual ? autoMinutes(readingHtmls(lesson.content, lesson.parts), wpm) : null;
  const total = timed ?? (lesson.minutes || null);
  const base: Pick = { lessonId: lesson.id, lessonTitle: lesson.title, minutes: total, started: read.has(lesson.id) };

  const parts = isText ? resolveParts(lesson.content, lesson.parts) : [];
  const done = read.get(lesson.id);
  if (parts.length === 0 || !done) return base;
  const at = parts.findIndex((p, i) => i > 0 && !done.has(p.id));
  if (at < 0) return { ...base, minutes: null };
  return {
    ...base,
    partId: parts[at].id,
    partLabel: `Part ${at} · ${parts[at].title}`,
    minutes: total ? shareOfMinutes(parts[at].html, parts.map((p) => p.html), total) : null,
  };
}
