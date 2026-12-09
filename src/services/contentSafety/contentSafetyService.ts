// Safety helpers around the content editors and the owner's locked content (see migration 20261214100000):
//   - drafts:   an unsaved editor is copied to the server now and then, so a closed tab or a power cut loses nothing
//   - versions: every Save keeps a copy (newest 10 per item) so an older version can be brought back
//   - change requests: a company that cannot edit a locked item sends the platform owner a short note
//   - owner updates:   which of my items the platform owner changed recently

import { supabase } from '../../lib/supabase';
import { ownCompanyId } from '../../utils/ownCompany';
import { getCurrentUser } from '../auth/session';
import type { LockKind } from '../ownerLock/ownerLockService';

export type DraftKind = 'lesson' | 'induction_section' | 'project_section';

export interface SavedVersion { id: string; snapshot: unknown; saved_by_name: string; created_at: string }
export interface StoredDraft { snapshot: unknown; updated_at: string }

export async function saveDraft(kind: DraftKind, key: string, snapshot: unknown): Promise<string | null> {
  const company = ownCompanyId();
  const user = (await supabase.auth.getUser()).data.user;
  if (!company || !user) return null;
  const now = new Date().toISOString();
  const { error } = await supabase.from('content_drafts').upsert(
    { company_id: company, user_id: user.id, item_kind: kind, item_key: key, snapshot, updated_at: now },
    { onConflict: 'user_id,item_kind,item_key' },
  );
  return error ? null : now;
}

export async function loadDraft(kind: DraftKind, key: string): Promise<StoredDraft | null> {
  const { data } = await supabase.from('content_drafts').select('snapshot, updated_at').eq('item_kind', kind).eq('item_key', key).maybeSingle();
  return data ? { snapshot: data.snapshot, updated_at: data.updated_at as string } : null;
}

export async function deleteDraft(kind: DraftKind, key: string): Promise<void> {
  await supabase.from('content_drafts').delete().eq('item_kind', kind).eq('item_key', key);
}

/** Called right after a successful Save: the draft is no longer needed and what was saved becomes the newest version. */
export async function recordSaved(kind: DraftKind, key: string, snapshot: unknown): Promise<void> {
  try {
    const company = ownCompanyId();
    if (!company) return;
    await deleteDraft(kind, key);
    const u = getCurrentUser();
    const name = [u?.firstName, u?.lastName].filter(Boolean).join(' ') || '';
    const { data: last } = await supabase.from('content_versions').select('snapshot').eq('item_kind', kind).eq('item_key', key).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (last && JSON.stringify(last.snapshot) === JSON.stringify(snapshot)) return;   // nothing new to keep
    await supabase.from('content_versions').insert({ company_id: company, item_kind: kind, item_key: key, snapshot, saved_by_name: name });
  } catch { /* the save itself already worked; the history is a bonus */ }
}

export async function listVersions(kind: DraftKind, key: string): Promise<SavedVersion[]> {
  const { data } = await supabase.from('content_versions').select('id, snapshot, saved_by_name, created_at').eq('item_kind', kind).eq('item_key', key).order('created_at', { ascending: false }).limit(10);
  return (data ?? []) as SavedVersion[];
}

// ── change requests ─────────────────────────────────────────────────────────
export interface ChangeRequest { id: string; company_id: string; company_name: string; kind: string; item_title: string; message: string; requested_by_name: string; status: string; created_at: string }

export async function requestOwnerChange(kind: LockKind, itemId: string, title: string, message: string): Promise<void> {
  const { error } = await supabase.rpc('request_owner_change', { p_kind: kind, p_item: itemId, p_title: title, p_message: message });
  if (error) throw new Error(error.message);
}

export async function listChangeRequests(includeDone = false): Promise<ChangeRequest[]> {
  const { data, error } = await supabase.rpc('platform_list_change_requests', { p_include_done: includeDone });
  if (error) throw new Error(error.message);
  return (data ?? []) as ChangeRequest[];
}

export async function closeChangeRequest(id: string): Promise<void> {
  const { error } = await supabase.rpc('platform_close_change_request', { p_id: id });
  if (error) throw new Error(error.message);
}

// ── "updated by the owner" ──────────────────────────────────────────────────
let updates: Promise<Map<string, string>> | null = null;

export function loadMyOwnerUpdates(force = false): Promise<Map<string, string>> {
  if (force || !updates) {
    updates = Promise.resolve(supabase.rpc('my_owner_updates'))
      .then(({ data, error }) => {
        if (error) { updates = null; return new Map<string, string>(); }
        return new Map((data as { kind: string; id: string; updated_at: string }[] | null ?? []).map((r) => [`${r.kind}:${r.id}`, r.updated_at] as [string, string]));
      })
      .catch(() => { updates = null; return new Map<string, string>(); });
  }
  return updates;
}
