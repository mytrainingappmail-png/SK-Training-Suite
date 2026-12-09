// Owner's content lock. Content the platform owner sends to a company can be locked: the company may hide it but not edit or
// delete it (enforced in the database; this file only lets the screens know, so they can explain instead of failing).
//   - a company asks: which of MY courses / induction days / projects are locked?   -> loadMyLockedRoots()
//   - the platform owner sets the lock on their own (master) items                  -> setOwnerLock / setAllOwnerLocks

import { supabase } from '../../lib/supabase';

export type LockKind = 'course' | 'induction_day' | 'project' | 'video';

/** Shown whenever someone tries to change or delete a locked item. */
export const LOCKED_MESSAGE = "This content belongs to the platform owner and is locked. You can hide it from your employees, but it cannot be edited or deleted.";

export const lockKey = (kind: LockKind, id: string) => `${kind}:${id}`;

let mine: Promise<Set<string>> | null = null;

/** The company's locked items, as `kind:id` keys. If it cannot be read nothing is shown as locked (the database still protects it). */
export function loadMyLockedRoots(force = false): Promise<Set<string>> {
  if (force || !mine) {
    mine = Promise.resolve(supabase.rpc('my_locked_roots'))
      .then(({ data, error }) => {
        if (error) { mine = null; return new Set<string>(); }
        return new Set((data as { kind: LockKind; id: string }[] | null ?? []).map((r) => lockKey(r.kind, r.id)));
      })
      .catch(() => { mine = null; return new Set<string>(); });
  }
  return mine;
}

export function forgetMyLockedRoots() { mine = null; }

let ownerLocks: Promise<Map<string, boolean>> | null = null;

/** Owner only: the lock of each master item. An item with no entry counts as locked (that is the default for anything new). Read once and shared by every switch on the screen. */
export function getOwnerLocks(force = false): Promise<Map<string, boolean>> {
  if (force || !ownerLocks) {
    ownerLocks = Promise.resolve(supabase.rpc('platform_get_owner_locks')).then(({ data, error }) => {
      if (error) throw new Error(error.message);
      return new Map((data as { kind: LockKind; source_id: string; locked: boolean }[] | null ?? []).map((r) => [lockKey(r.kind, r.source_id), r.locked] as [string, boolean]));
    });
    ownerLocks.catch(() => { ownerLocks = null; });
  }
  return ownerLocks;
}

export async function setOwnerLock(kind: LockKind, sourceId: string, locked: boolean): Promise<void> {
  const { error } = await supabase.rpc('platform_set_owner_lock', { p_kind: kind, p_source: sourceId, p_locked: locked });
  if (error) throw new Error(error.message);
  void getOwnerLocks().then((m) => m.set(lockKey(kind, sourceId), locked)).catch(() => undefined);
}

export async function setAllOwnerLocks(locked: boolean): Promise<number> {
  const { data, error } = await supabase.rpc('platform_set_all_owner_locks', { p_locked: locked });
  if (error) throw new Error(error.message);
  ownerLocks = null;
  return Number(data ?? 0);
}
