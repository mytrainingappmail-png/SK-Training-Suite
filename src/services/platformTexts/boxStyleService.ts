// The boxes in the writing toolbar's "Box" menu. Eight come with the app; the platform owner can rename, recolour or hide
// them and add new ones. Changes are rows of platform_texts (key "box_<id>"), so no new table is needed.
// A page keeps the look its box had when it was put in: the name and colour travel with the page.

import { supabase } from '../../lib/supabase';
import { BOX_LOOKS, CALLOUTS, type BoxLook } from '../../components/shared/textStyling';

export interface BoxStyle {
  id: string;
  label: string;
  look: BoxLook;
  color: string;
  /** one of the eight that come with the app */
  builtin: boolean;
  /** added or changed by the owner: its name and colour are written into the page */
  custom: boolean;
  hidden: boolean;
}

export const BOX_NAME_MAX = 40;
const PREFIX = 'box_';

const builtins = (): BoxStyle[] => CALLOUTS.map((c) => ({ id: c.id, label: c.label, look: 'side', color: c.border, builtin: true, custom: false, hidden: false }));

interface Stored { n?: string; s?: string; c?: string; off?: number }

/** The app's own boxes with the owner's changes and additions laid over them. */
export function mergeBoxes(rows: { key: string; value: string }[]): BoxStyle[] {
  const list = builtins();
  for (const row of [...rows].sort((a, b) => a.key.localeCompare(b.key))) {
    if (!row.key.startsWith(PREFIX)) continue;
    const id = row.key.slice(PREFIX.length);
    let v: Stored;
    try { v = JSON.parse(row.value) as Stored; } catch { continue; }
    let box = list.find((b) => b.id === id);
    if (!box) {
      if (!v.n) continue;
      box = { id, label: v.n, look: 'side', color: '#1E3A8A', builtin: false, custom: true, hidden: false };
      list.push(box);
    }
    box.hidden = !!v.off;
    if (v.n) {
      box.custom = true;
      box.label = v.n.slice(0, BOX_NAME_MAX);
      if (BOX_LOOKS.some(([l]) => l === v.s)) box.look = v.s as BoxLook;
      if (/^#[0-9a-f]{6}$/i.test(v.c ?? '')) box.color = v.c!;
    }
  }
  return list;
}

export function storedBox(box: BoxStyle): string {
  const own = box.custom ? { n: box.label.trim().slice(0, BOX_NAME_MAX), s: box.look, c: box.color } : {};
  return JSON.stringify({ ...own, ...(box.hidden ? { off: 1 } : {}) });
}

export async function loadBoxes(): Promise<BoxStyle[]> {
  const { data } = await supabase.from('platform_texts').select('key, value').like('key', `${PREFIX}%`);
  return mergeBoxes((data ?? []) as { key: string; value: string }[]);
}

export async function saveBox(box: BoxStyle): Promise<void> {
  const { data, error } = await supabase.from('platform_texts')
    .upsert({ key: PREFIX + box.id, value: storedBox(box), updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select('key');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('Only the platform owner can change the boxes.');
}

/** An own box is removed; a changed app box goes back to how it came. Pages already written keep their look. */
export async function removeBox(id: string): Promise<void> {
  const { error } = await supabase.from('platform_texts').delete().eq('key', PREFIX + id);
  if (error) throw new Error(error.message);
}
