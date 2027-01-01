// One switch on a course in the admin lists: "next chapter only after passing the test". It saves at once, so nobody has to
// open the course for it. The detailed rules (attempts, time, pass mark) stay in "Test rules for all chapters" inside.

import { useState } from 'react';
import { useAuthorization } from '../../hooks/useAuthorization';
import { loadCourseTestSetup, setCourseTestLock } from '../../repositories/simpleCourse/courseTestRulesRepository';
import { lockQuestion } from '../../utils/courseTestRules';

export default function CourseLockSwitch({ courseId, courseName, on, ownerLocked, onChanged, label = 'Next chapter only after passing the test' }: {
  courseId: string;
  courseName: string;
  on: boolean;
  /** Sent and locked by the platform owner: it can be seen but not changed. */
  ownerLocked: boolean;
  onChanged: (on: boolean) => void;
  /** A shorter name where there is little room (the table of the Courses screen). */
  label?: string;
}) {
  const { can, PERMISSIONS } = useAuthorization();
  const [busy, setBusy] = useState(false);
  const canEdit = can(PERMISSIONS.EDIT_COURSE) && !ownerLocked;

  async function flip() {
    setBusy(true);
    try {
      const setup = await loadCourseTestSetup(courseId);
      const next = !on;
      const empty = setup.tests.filter((t) => t.questions === 0).length;
      if (confirm(lockQuestion(courseName, next, setup.tests.length, empty))) {
        await setCourseTestLock(courseId, next, setup);
        onChanged(next);
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not change the chapter lock. Please try again.');
    }
    setBusy(false);
  }

  return (
    <button
      type="button" role="switch" aria-checked={on} disabled={!canEdit || busy} onClick={() => void flip()}
      title={on ? 'The next chapter opens only after the test is passed' : 'The next chapter opens even without passing the test'}
      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition disabled:opacity-60 ${on ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
    >
      <span>🔒 {label}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span className={`relative h-5 w-9 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
        </span>
        <span className="w-7">{busy ? '…' : on ? 'ON' : 'OFF'}</span>
      </span>
    </button>
  );
}
