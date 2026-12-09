// A small strip under an editor that protects the writer's effort:
//   - while there are unsaved changes, a copy is kept on the server every minute (and when the tab is hidden or closed)
//   - when the editor opens and an unsaved copy from before is found, it offers to bring it back
//   - "Earlier versions" lists the last 10 saved versions, any of which can be brought back into the editor
// Bringing something back only fills the editor; nothing changes for employees until the person presses Save.

import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteDraft, listVersions, loadDraft, saveDraft, type DraftKind, type SavedVersion, type StoredDraft } from '../../services/contentSafety/contentSafetyService';

const AUTOSAVE_MS = 60_000;

function clock(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === today.toDateString() ? `today ${time}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

export default function DraftSafety({ kind, itemKey, snapshot, dirty, enabled = true, savedTick = 0, onRestore }: {
  kind: DraftKind;
  itemKey: string;
  /** Everything the person is editing, as plain data (it is stored and handed back to onRestore as it is). */
  snapshot: unknown;
  /** Leave out when the editor cannot tell: then whatever it holds a moment after opening counts as "nothing changed yet". */
  dirty?: boolean;
  enabled?: boolean;
  /** Change this number after every successful Save so the version list refreshes. */
  savedTick?: number;
  onRestore: (snapshot: never) => void;
}) {
  const [found, setFound] = useState<StoredDraft | null>(null);
  const [keptAt, setKeptAt] = useState<string | null>(null);
  const [showVersions, setShowVersions] = useState(false);
  const [versions, setVersions] = useState<SavedVersion[] | null>(null);
  const baseline = useRef<string | null>(null);
  const json = JSON.stringify(snapshot);
  const isDirty = dirty ?? (baseline.current !== null && json !== baseline.current);
  const latest = useRef({ snapshot, dirty: isDirty });
  latest.current = { snapshot, dirty: isDirty };
  const lastPushed = useRef('');

  // an editor that cannot say whether it is changed: its text a moment after opening is the starting point (editors tidy their text when they open)
  const jsonNow = useRef(json);
  jsonNow.current = json;
  useEffect(() => {
    baseline.current = null;
    if (dirty !== undefined) return;
    const t = window.setTimeout(() => { baseline.current = jsonNow.current; }, 1500);
    return () => window.clearTimeout(t);
  }, [kind, itemKey, dirty]);

  // an unsaved copy from an earlier visit?
  useEffect(() => {
    if (!enabled) return;
    let off = false;
    setFound(null); setKeptAt(null); lastPushed.current = '';
    void loadDraft(kind, itemKey).then((d) => {
      if (off || !d) return;
      if (JSON.stringify(d.snapshot) !== JSON.stringify(latest.current.snapshot) && !latest.current.dirty) setFound(d);
      else void deleteDraft(kind, itemKey);
    });
    return () => { off = true; };
  }, [kind, itemKey, enabled]);

  const push = useCallback(async () => {
    const { snapshot: s, dirty: d } = latest.current;
    if (!d) return;
    const now = JSON.stringify(s);
    if (now === lastPushed.current) return;
    lastPushed.current = now;
    const at = await saveDraft(kind, itemKey, s);
    if (at) setKeptAt(at); else lastPushed.current = '';
  }, [kind, itemKey]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => { void push(); }, AUTOSAVE_MS);
    const hide = () => { if (document.visibilityState === 'hidden') void push(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', hide); };
  }, [enabled, push]);

  // once saved, the kept draft is gone: forget the "kept" note
  useEffect(() => { if (savedTick > 0) { setKeptAt(null); lastPushed.current = ''; setVersions(null); } }, [savedTick]);

  useEffect(() => {
    if (!showVersions || versions !== null) return;
    let off = false;
    void listVersions(kind, itemKey).then((v) => { if (!off) setVersions(v); });
    return () => { off = true; };
  }, [showVersions, versions, kind, itemKey]);

  if (!enabled) return null;

  return (
    <div className="space-y-2">
      {found && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">📝 Unsaved work from {clock(found.updated_at)} was found.</p>
          <p className="text-xs">It was kept automatically because it was never saved. Bring it back to carry on, or throw it away.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => { onRestore(found.snapshot as never); setFound(null); }} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">Bring it back</button>
            <button type="button" onClick={() => { void deleteDraft(kind, itemKey); setFound(null); }} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100">Throw it away</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        {keptAt
          ? <span>☁️ Your unsaved work is kept safely on the server ({clock(keptAt)}).</span>
          : isDirty ? <span>☁️ Your unsaved work will be kept on the server automatically.</span> : null}
        <button type="button" onClick={() => setShowVersions((v) => !v)} className="font-semibold text-indigo-600 hover:underline">🕘 Earlier versions</button>
      </div>
      {showVersions && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          {versions === null && <p className="text-xs text-slate-400">Loading…</p>}
          {versions !== null && versions.length === 0 && <p className="text-xs text-slate-500">No earlier versions yet. Every time you press Save, the saved version is kept here (the last 10).</p>}
          {versions !== null && versions.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {versions.map((v, i) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-slate-700">{clock(v.created_at)}{v.saved_by_name ? ` · ${v.saved_by_name}` : ''}{i === 0 ? <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">latest save</span> : null}</span>
                  <button type="button" onClick={() => { if (window.confirm('Put this version into the editor? What is in the editor now will be replaced (nothing is saved until you press Save).')) { onRestore(v.snapshot as never); setShowVersions(false); } }} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">Bring this version back</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
