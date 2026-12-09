// Small pieces of the owner's content lock shown on the screens.
//   useLockedRoots()   - for a company: which of my courses / days / projects the platform owner has locked
//   LockedNotice       - the yellow note at the top of a locked item
//   OwnerLockSwitch    - for the platform owner: lock / unlock one of their own items for the companies that received it

import { useCallback, useEffect, useState } from 'react';
import { getOwnerLocks, loadMyLockedRoots, lockKey, LOCKED_MESSAGE, setOwnerLock, type LockKind } from '../../services/ownerLock/ownerLockService';
import { isPlatformOwner } from '../../services/platformTexts/platformTextService';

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

export function LockedNotice({ what = 'content' }: { what?: string }) {
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      🔒 This {what} belongs to the platform owner. You can <b>hide</b> it from your employees (and put it in a different order), but it cannot be edited or deleted.
    </p>
  );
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
