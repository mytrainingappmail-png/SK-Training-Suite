// Table user_preferences - the signed-in person's own rows only (RLS: user_id = auth.uid()).

import { supabase } from '../../lib/supabase';

export interface StoredPreference {
  found: boolean;
  value: unknown;
}

/** True when there is a Supabase Auth session (people still on the legacy login have none). */
export async function hasAuthSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return data.session !== null;
}

export async function fetchPreference(prefKey: string): Promise<StoredPreference> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('value')
    .eq('pref_key', prefKey)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { value: unknown } | null;
  return row ? { found: true, value: row.value } : { found: false, value: null };
}

export async function upsertPreference(prefKey: string, value: unknown): Promise<void> {
  // user_id is filled in by the database (default auth.uid())
  const { error } = await supabase
    .from('user_preferences')
    .upsert({ pref_key: prefKey, value }, { onConflict: 'user_id,pref_key' });
  if (error) throw new Error(error.message);
}
