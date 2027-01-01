// "Test rules for all chapters" of a course: one set of settings the admin applies to every chapter / lesson test, and the
// rule that keeps the next lesson closed until the test before it is passed. A value of null means "leave each test as it is".

/** The course's final test is a quiz lesson placed at this order or later; it keeps its own settings. */
export const FINAL_TEST_ORDER = 1000;

export interface CourseTestRules {
  required: boolean | null;
  attempts: number | null;
  minutes: number | null;
  passPercent: number | null;
  shuffleQuestions: boolean | null;
  shuffleOptions: boolean | null;
}

export const NO_RULES: CourseTestRules = { required: null, attempts: null, minutes: null, passPercent: null, shuffleQuestions: null, shuffleOptions: null };

export const RULE_LIMITS = { attempts: [1, 50], minutes: [1, 600], passPercent: [1, 100] } as const;

const flag = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const whole = (v: unknown, [min, max]: readonly [number, number]): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** What is stored on the course, read safely (anything unknown becomes "leave as it is"). */
export function cleanRules(raw: unknown): CourseTestRules {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    required: flag(o.required),
    attempts: whole(o.attempts, RULE_LIMITS.attempts),
    minutes: whole(o.minutes, RULE_LIMITS.minutes),
    passPercent: whole(o.passPercent, RULE_LIMITS.passPercent),
    shuffleQuestions: flag(o.shuffleQuestions),
    shuffleOptions: flag(o.shuffleOptions),
  };
}

/** The columns of a test that these rules change. */
export function assessmentPatch(r: CourseTestRules): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (r.required !== null) patch.must_pass = r.required; // a compulsory test also shows in Reports -> Pending tests
  if (r.attempts !== null) patch.maximum_attempts = r.attempts;
  if (r.minutes !== null) patch.duration_minutes = r.minutes;
  if (r.passPercent !== null) patch.passing_percentage = r.passPercent;
  if (r.shuffleQuestions !== null) patch.shuffle_questions = r.shuffleQuestions;
  if (r.shuffleOptions !== null) patch.shuffle_options = r.shuffleOptions;
  return patch;
}

/** The changes in plain words, for the "are you sure?" question. */
export function describeRules(r: CourseTestRules, lock: boolean): string[] {
  const yes = (v: boolean) => (v ? 'Yes' : 'No');
  const out: string[] = [];
  if (r.required !== null) out.push(r.required ? 'Every test must be passed' : 'Tests are optional');
  out.push(lock ? 'Next lesson stays locked until the test is passed' : 'Next lesson is NOT locked by tests');
  if (r.attempts !== null) out.push(`Attempts allowed: ${r.attempts}`);
  if (r.minutes !== null) out.push(`Time limit: ${r.minutes} minutes`);
  if (r.passPercent !== null) out.push(`Pass mark: ${r.passPercent}%`);
  if (r.shuffleQuestions !== null) out.push(`Shuffle questions: ${yes(r.shuffleQuestions)}`);
  if (r.shuffleOptions !== null) out.push(`Shuffle answers: ${yes(r.shuffleOptions)}`);
  return out;
}

/** The "are you sure?" question of the chapter-lock switch on the course list. */
export function lockQuestion(courseName: string, lock: boolean, tests: number, empty: number): string {
  if (!lock) return `Turn the lock OFF for “${courseName}”?\n\nThe next chapter will open even without passing the test. Tests and results stay as they are.`;
  const lines = tests === 0
    ? ['This course has no chapter tests yet. The lock starts working when you add them.']
    : [
        `${tests} chapter test${tests === 1 ? ' becomes' : 's become'} compulsory (shown in Reports → Pending tests)`,
        'People who moved ahead without passing are held back until they pass',
        'Attempts, time and pass mark stay as they are',
      ];
  if (empty > 0) lines.push(`${empty} test${empty === 1 ? ' has' : 's have'} no questions: ${empty === 1 ? 'it does' : 'they do'} not lock anything`);
  return `Lock “${courseName}”?\n\nThe next chapter will open only after the test before it is passed.\n• ${lines.join('\n• ')}`;
}

export interface GateLesson { lessonType: string; displayOrder: number; assessmentId: string | null; testRequired: boolean }

/**
 * True while this lesson's test still has to be passed. `ready` = tests that can actually be taken (switched on and with
 * questions); a test nobody can take must never lock anyone out. null = not known yet.
 */
export function testPending(l: GateLesson, passed: ReadonlySet<string>, ready: ReadonlySet<string> | null): boolean {
  if (!l.assessmentId) return false;
  if (l.lessonType === 'quiz' && l.displayOrder >= FINAL_TEST_ORDER) return false; // the final test comes last anyway
  if (l.lessonType !== 'quiz' && !l.testRequired) return false;
  if (ready && !ready.has(l.assessmentId)) return false;
  return !passed.has(l.assessmentId);
}
