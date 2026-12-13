// The platform owner's Recycle Bin (see migration 20261217100000). The database fills it on every delete.

import { supabase } from '../../lib/supabase';

export interface BinItem {
  id: string;
  kind: string;
  title: string;
  deleted_at: string;
  expires_at: string;
}

export async function listBin(): Promise<BinItem[]> {
  await supabase.rpc('purge_content_bin');
  const { data, error } = await supabase.from('content_bin_items').select('id, kind, title, deleted_at, expires_at').order('deleted_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as BinItem[];
}

export async function restoreItem(id: string): Promise<void> {
  const { error } = await supabase.rpc('restore_content_bin', { p_id: id });
  if (error) throw new Error(error.message);
}

export async function deleteItemForever(id: string): Promise<void> {
  const { error } = await supabase.from('content_bin_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
