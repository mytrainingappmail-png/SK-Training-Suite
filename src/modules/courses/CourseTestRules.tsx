// "Test rules for all chapters": one place at the top of a course where the admin sets, for every chapter / lesson test at
// once, whether it must be passed, whether the next lesson stays locked, attempts, time, pass mark and shuffle.

import { useCallback, useEffect, useState } from 'react';
import { applyCourseTestRules, loadCourseTestSetup } from '../../repositories/simpleCourse/courseTestRulesRepository';
import type { CourseTestSetup } from '../../repositories/simpleCourse/courseTestRulesRepository';
import { RULE_LIMITS, describeRules } from '../../utils/courseTestRules';
import type { CourseTestRules as Rules } from '../../utils/courseTestRules';

const INPUT = 'w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40 disabled:bg-slate-100 disabled:text-slate-500';

type Choice = 'keep' | 'yes' | 'no';
const toChoice = (v: boolean | null): Choice => (v === null ? 'keep' : v ? 'yes' : 'no');
const fromChoice = (c: Choice): boolean | null => (c === 'keep' ? null : c === 'yes');
const toText = (v: number | null) => (v === null ? '' : String(v));

interface Form { required: Choice; lock: boolean; attempts: string; minutes: string; passPercent: string; shuffleQuestions: Choice; shuffleOptions: Choice }

/** What the tests have today: "3", or "15 to 45" when the chapters differ. */
function today(values: number[]): string {
  if (values.length === 0) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? `Now: ${min}` : `Now: ${min} to ${max}`;
}

export default function CourseTestRules({ courseId, canEdit, refreshKey, beforeApply, onApplied }: {
  courseId: string;
  canEdit: boolean;
  /** Changes whenever lessons or tests change, so the counts stay right. */
  refreshKey: unknown;
  /** Return false to stop (for example: a lesson has unsaved changes and the person wants to keep them). */
  beforeApply: () => boolean;
  onApplied: () => Promise<void>;
}) {
  const [setup, setSetup] = useState<CourseTestSetup | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const s = await loadCourseTestSetup(courseId);
    setSetup(s);
    // the form is filled once; later reloads only refresh the counts, so what is being typed stays
    setForm((f) => f ?? {
      required: s.rules ? toChoice(s.rules.required) : 'yes',
      lock: s.lock,
      attempts: toText(s.rules?.attempts ?? null),
      minutes: toText(s.rules?.minutes ?? null),
      passPercent: toText(s.rules?.passPercent ?? null),
      shuffleQuestions: toChoice(s.rules?.shuffleQuestions ?? null),
      shuffleOptions: toChoice(s.rules?.shuffleOptions ?? null),
    });
  }, [courseId]);

  useEffect(() => {
    Promise.resolve().then(load).catch((e) => setProblem(e instanceof Error ? e.message : 'Could not load the test rules.'));
  }, [load, refreshKey]);

  if (!setup || !form) return problem ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{problem}</p> : null;

  const set = (patch: Partial<Form>) => { setForm({ ...form, ...patch }); setNote(''); setProblem(''); };
  const tests = setup.tests;
  const compulsory = tests.filter((t) => t.required && t.mustPass).length;
  const empty = tests.filter((t) => t.questions === 0);

  function read(value: string, [min, max]: readonly [number, number], label: string): number | null {
    if (value.trim() === '') return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
    return n;
  }

  async function apply() {
    if (!form) return;
    setProblem('');
    setNote('');
    let rules: Rules;
    try {
      rules = {
        required: form.lock ? true : fromChoice(form.required), // a lock only makes sense over tests that must be passed
        attempts: read(form.attempts, RULE_LIMITS.attempts, 'Attempts'),
        minutes: read(form.minutes, RULE_LIMITS.minutes, 'Time limit'),
        passPercent: read(form.passPercent, RULE_LIMITS.passPercent, 'Pass mark'),
        shuffleQuestions: fromChoice(form.shuffleQuestions),
        shuffleOptions: fromChoice(form.shuffleOptions),
      };
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Check the numbers.');
      return;
    }
    const title = tests.length > 0 ? `Apply to all ${tests.length} test${tests.length === 1 ? '' : 's'} of this course?` : 'Save these rules for the tests you add later?';
    if (!confirm(`${title}\n\n• ${describeRules(rules, form.lock).join('\n• ')}`)) return;
    if (!beforeApply()) return;
    setBusy(true);
    try {
      await applyCourseTestRules(courseId, rules, form.lock, tests);
      await load();
      await onApplied();
      setNote(tests.length > 0 ? `Done — applied to ${tests.length} test${tests.length === 1 ? '' : 's'}.` : 'Saved. New tests in this course will use these rules.');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not apply the rules. Please try again.');
    }
    setBusy(false);
  }

  const off = !canEdit || busy;
  const number = (key: 'attempts' | 'minutes' | 'passPercent', label: string, limits: readonly [number, number], now: number[]) => (
    <label className="block text-xs font-semibold text-slate-500">{label}
      <input type="number" inputMode="numeric" min={limits[0]} max={limits[1]} disabled={off} value={form[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)} placeholder="Keep as it is" className={`${INPUT} mt-1`} />
      <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{today(now) || ' '}</span>
    </label>
  );
  const choice = (key: 'shuffleQuestions' | 'shuffleOptions', label: string) => (
    <label className="block text-xs font-semibold text-slate-500">{label}
      <select disabled={off} value={form[key]} onChange={(e) => set({ [key]: e.target.value as Choice } as Partial<Form>)} className={`${INPUT} mt-1`}>
        <option value="keep">Keep as it is</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  );

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-2 ring-amber-300 sm:p-5">
      <h3 className="text-base font-bold text-slate-900">📝 Test rules for all chapters</h3>
      <p className="mt-1 text-xs text-slate-500">
        {tests.length === 0
          ? 'This course has no chapter tests yet. Rules saved here are used for the tests you add.'
          : `${tests.length} test${tests.length === 1 ? '' : 's'} in this course · ${compulsory} compulsory now · Next-lesson lock is ${setup.lock ? 'ON' : 'OFF'}`}
      </p>

      <div className="mt-4 space-y-3">
        <label className="block text-xs font-semibold text-slate-500">Must employees pass the tests?
          <select disabled={off || form.lock} value={form.lock ? 'yes' : form.required} onChange={(e) => set({ required: e.target.value as Choice })} className={`${INPUT} mt-1 block sm:max-w-md`}>
            <option value="yes">Yes — must pass (shows in Reports)</option>
            <option value="no">No — tests are optional</option>
            <option value="keep">Keep each test as it is</option>
          </select>
        </label>

        <label className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <input type="checkbox" className="mt-1" disabled={off} checked={form.lock} onChange={(e) => set({ lock: e.target.checked })} />
          <span><b>Lock the next lesson and chapter</b> until the test is passed (not given or failed = locked).</span>
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {number('attempts', 'Attempts allowed', RULE_LIMITS.attempts, tests.map((t) => t.attempts))}
          {number('minutes', 'Time limit (minutes)', RULE_LIMITS.minutes, tests.map((t) => t.minutes))}
          {number('passPercent', 'Pass mark (%)', RULE_LIMITS.passPercent, tests.map((t) => t.passPercent))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {choice('shuffleQuestions', 'Shuffle questions')}
          {choice('shuffleOptions', 'Shuffle answers')}
        </div>
      </div>

      {empty.length > 0 && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {empty.length} test{empty.length === 1 ? ' has' : 's have'} no questions yet ({empty.slice(0, 3).map((t) => t.lessonTitle).join(', ')}{empty.length > 3 ? '…' : ''}). Add questions: an empty test cannot be taken, so it never locks the next lesson.
        </p>
      )}
      {problem && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{problem}</p>}
      {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{note}</p>}

      {canEdit && (
        <button type="button" disabled={busy} onClick={() => void apply()} className="mt-3 w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50 sm:w-auto">
          {busy ? 'Applying…' : tests.length > 0 ? `Apply to all ${tests.length} test${tests.length === 1 ? '' : 's'}` : 'Save for new tests'}
        </button>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
        Who has not passed: <b>Reports → Pending tests</b> (use “+ Attempts” there for someone who has used all attempts).
        One test can still be changed from inside its own lesson. The Final test below keeps its own settings.
      </p>
    </div>
  );
}
