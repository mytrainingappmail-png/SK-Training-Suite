// Small pieces of the owner's content lock shown on the screens.
//   useLockedRoots()   - for a company: which of my courses / days / projects the platform owner has locked
//   LockedNotice       - the yellow note at the top of a locked item
//   OwnerLockSwitch    - for the platform owner: lock / unlock one of their own items for the companies that received it
//   AskOwnerButton     - for a company: send the platform owner a short "please change this" note about a locked item
//   OwnerUpdatedBadge  - for a company: "Updated by the owner" on items the owner changed in the last 14 days

import { useCallback, useEffect, useState } from 'react';
import { getOwnerLocks, loadMyLockedRoots, lockKey, LOCKED_MESSAGE, setOwnerLock, type LockKind } from '../../services/ownerLock/ownerLockService';
import { isPlatformOwner } from '../../services/platformTexts/platformTextService';
import { loadMyOwnerUpdates, requestOwnerChange } from '../../services/contentSafety/contentSafetyService';

export function useLockedRoots() {
  const [locked, setLocked] = useState<Set<string>>(new Set());
  useEffect(() => {
    let off = false;
    void loadMyLockedRoots().then((s) => { if (!off) setLocked(s); });
    return () => { off = true; };
  }, []);
  const isLocked = useCallback((kind: LockKind, id: string | null | undefined) => !!id && locked.has(lockKey(kind, id)), [locked]);
  return { isLocked };
}

export function LockedNotice({ what = 'content', kind, id, title }: { what?: string; kind?: LockKind; id?: string; title?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p>🔒 This {what} belongs to the platform owner. You can <b>hide</b> it from your employees (and put it in a different order), but it cannot be edited or deleted.</p>
      {kind && id && <AskOwnerButton kind={kind} id={id} title={title ?? ''} />}
    </div>
  );
}

/** A company asks the platform owner for a change to a locked item. */
export function AskOwnerButton({ kind, id, title, small = false }: { kind: LockKind; id: string; title: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send() {
    setBusy(true); setMsg(null);
    try {
      await requestOwnerChange(kind, id, title, text);
      setMsg({ ok: true, text: 'Sent. The platform owner will see your note.' });
      setText('');
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not send the note.' }); }
    setBusy(false);
  }

  return (
    <>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); setMsg(null); }}
        className={`rounded-lg border border-amber-300 bg-white font-semibold text-amber-900 hover:bg-amber-100 ${small ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs'}`}>💬 Ask the owner to change this</button>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-slate-900">Ask the platform owner for a change</h3>
            <p className="mt-1 text-xs text-slate-500">{title ? `About: ${title}. ` : ''}This is locked, so only the owner can change it. Say what you would like changed.</p>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} placeholder="For example: please correct the price on page 2."
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
            {msg && <p className={`mt-2 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">{msg?.ok ? 'Close' : 'Cancel'}</button>
              {!msg?.ok && <button type="button" onClick={() => void send()} disabled={busy || !text.trim()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Sending…' : 'Send note'}</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** "Updated by the owner" for an item whose copy the platform owner changed in the last 14 days. */
export function OwnerUpdatedBadge({ kind, id }: { kind: LockKind; id: string | null | undefined }) {
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    if (!id) return;
    void loadMyOwnerUpdates().then((m) => { if (!off) setAt(m.get(`${kind}:${id}`) ?? null); });
    return () => { off = true; };
  }, [kind, id]);
  if (!at) return null;
  const day = new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });
  return <span title="The platform owner changed this after sending it to you" className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">🆕 Updated by owner · {day}</span>;
}

/** Owner only (renders nothing for anyone else). `id` must be the owner's OWN item, not a copy that was sent to a company. */
export function OwnerLockSwitch({ kind, id, compact = false }: { kind: LockKind; id: string; compact?: boolean }) {
  const [owner, setOwner] = useState(false);
  const [locked, setLocked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let off = false;
    void isPlatformOwner().then(async (o) => {
      if (off || !o) return;
      setOwner(true);
      try { const all = await getOwnerLocks(); if (!off) setLocked(all.get(lockKey(kind, id)) ?? true); } catch { if (!off) setLocked(null); }
    });
    return () => { off = true; };
  }, [kind, id]);

  if (!owner || locked === null) return null;

  async function flip() {
    setBusy(true); setErr('');
    try { await setOwnerLock(kind, id, !locked); setLocked(!locked); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not change the lock.'); }
    setBusy(false);
  }

  const title = locked
    ? 'Locked: companies that received this can hide it but not edit or delete it. Press to let them edit.'
    : 'Not locked: companies that received this can edit and delete their copy. Press to lock it.';
  return (
    <span className="inline-flex flex-col items-start">
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); void flip(); }} disabled={busy} title={title}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition disabled:opacity-50 ${locked ? 'bg-amber-100 text-amber-900 hover:bg-amber-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
        {locked ? '🔒 Locked for companies' : '🔓 Companies can edit'}
        {!compact && <span className="font-normal opacity-70">{locked ? '— they can only hide it' : '— press to lock'}</span>}
      </button>
      {err && <span className="mt-1 text-xs text-red-600">{err}</span>}
    </span>
  );
}

export { LOCKED_MESSAGE };
