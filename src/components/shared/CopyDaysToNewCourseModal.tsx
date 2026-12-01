// "Copy Days to a new Course": the chosen Induction Days become the Modules of a brand-new Course (same company), in one step.
// Each Module remembers its original Day, so it can be updated from either side later; nothing is moved or deleted in Induction.

import { useState } from 'react';
import { createCourseForDays, skippedLabel } from '../../services/induction/inductionCourseCopyService';
import type { NewCourseResult } from '../../services/induction/inductionCourseCopyService';

export default function CopyDaysToNewCourseModal({ days, defaultName = 'Induction Program', onClose, onCopied }: {
  days: { id: string; title: string }[];
  defaultName?: string;
  onClose: () => void;
  onCopied?: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(days.map((d) => d.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<NewCourseResult | null>(null);

  function toggle(id: string) {
    setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function run() {
    setError('');
    if (!name.trim()) { setError('Give the new course a name.'); return; }
    if (picked.size === 0) { setError('Tick at least one day.'); return; }
    setBusy(true);
    try {
      setResult(await createCourseForDays(name.trim(), days.filter((d) => picked.has(d.id)).map((d) => d.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The copy could not be made.');
    } finally {
      setBusy(false);
    }
  }

  function close() { if (result) onCopied?.(); onClose(); }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={!busy ? close : undefined} />
      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
        {result ? (
          <>
            <h3 className="mb-1 text-lg font-bold">✓ New course made</h3>
            <p className="mb-3 text-sm text-slate-600">
              <b>{name.trim()}</b> ({result.courseCode}) now has <b>{result.modules}</b> module{result.modules === 1 ? '' : 's'} with <b>{result.copied}</b> lesson{result.copied === 1 ? '' : 's'}.
              Open it in Courses to arrange or publish it. Your Induction days stay exactly as they are. Deleting a day or a module never deletes the other one. To bring a later change across, open the Day (or the Module) and press “Update the other one too”.
            </p>
            {result.skipped.length > 0 && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="mb-1 font-semibold">Not copied (a course has no place for it):</p>
                <ul className="list-disc pl-4">{result.skipped.map((s, i) => <li key={i}>{skippedLabel(s)}</li>)}</ul>
              </div>
            )}
            <div className="flex justify-end"><button onClick={close} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Done</button></div>
          </>
        ) : (
          <>
            <h3 className="mb-1 text-lg font-bold">📚 Copy days to a new Course</h3>
            <p className="mb-4 text-sm text-slate-600">Each ticked day becomes a Module of a brand-new course: page cards become text lessons (with their parts, FAQ and their own test), test cards become quiz lessons (with their questions) and FAQ cards become lessons that hold the FAQ. Your Induction days stay as they are.</p>

            <label className="mb-1 block text-xs font-semibold text-slate-600">Name of the new course</label>
            <input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} className="mb-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />

            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Days to copy ({picked.size} of {days.length})</span>
              <button type="button" className="text-xs font-semibold text-indigo-600 hover:underline" onClick={() => setPicked(picked.size === days.length ? new Set() : new Set(days.map((d) => d.id)))}>
                {picked.size === days.length ? 'Untick all' : 'Tick all'}
              </button>
            </div>
            <div className="mb-3 max-h-60 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {days.map((d) => (
                <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} disabled={busy} />
                  <span>{d.title}</span>
                </label>
              ))}
            </div>
            {error && <p className="mb-2 text-xs text-red-500">{error}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={onClose} disabled={busy} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => void run()} disabled={busy} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Copying…' : 'Make the course'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
