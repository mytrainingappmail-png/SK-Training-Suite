// Which parts of a long reading section this person has already opened (table reading_progress - own rows only).
// If it cannot be read or written (no network, not an employee), reading still works; only the ticks are not remembered.

import { supabase } from '../../lib/supabase';

export async function loadReadParts(contentKey: string): Promise<string[]> {
  const { data } = await supabase.from('reading_progress').select('part_id').eq('content_key', contentKey);
  return ((data ?? []) as { part_id: string }[]).map((r) => r.part_id);
}

export async function markPartRead(contentKey: string, partId: string): Promise<void> {
  // the database fills in whose row this is
  const { error } = await supabase.from('reading_progress')
    .upsert({ content_key: contentKey, part_id: partId }, { onConflict: 'employee_id,content_key,part_id', ignoreDuplicates: true });
  if (error) console.warn('[readingProgress] not saved:', error.message);
}
