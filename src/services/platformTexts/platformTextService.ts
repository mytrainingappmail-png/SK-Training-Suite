// Wording on employee screens that the platform owner can change (table platform_texts). Read once per page load.

import { supabase } from '../../lib/supabase';
import { checkInfoTipOwner } from '../../repositories/infoTips/infoTipRepository';

export type PlatformTextKey = 'parts_heading' | 'reading_words_per_minute' | 'celebrate_title' | 'celebrate_message' | 'daily_card_title'
  | 'chapter_box_border_width' | 'chapter_box_border_color';

/** Used only if the stored wording cannot be read. */
export const DEFAULT_TEXTS: Record<PlatformTextKey, string> = {
  parts_heading: 'This topic is divided into {count} parts · about {minutes} minutes',
  reading_words_per_minute: '200',
  celebrate_title: 'Congratulations!',
  celebrate_message: 'You finished all {count} parts of this topic.',
  daily_card_title: "Today's 5 minutes",
  // Course editor: the dark box around each chapter (border thickness in px, and its colour)
  chapter_box_border_width: '2',
  chapter_box_border_color: '#D4AF37',
};

const cache = new Map<PlatformTextKey, Promise<string>>();

export function fillText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

export function loadPlatformText(key: PlatformTextKey): Promise<string> {
  let hit = cache.get(key);
  if (!hit) {
    hit = Promise.resolve(supabase.from('platform_texts').select('value').eq('key', key).maybeSingle())
      .then(({ data }) => (data as { value?: string } | null)?.value?.trim() || DEFAULT_TEXTS[key])
      .catch(() => { cache.delete(key); return DEFAULT_TEXTS[key]; });
    cache.set(key, hit);
  }
  return hit;
}

export async function savePlatformText(key: PlatformTextKey, value: string): Promise<string> {
  const clean = value.trim() || DEFAULT_TEXTS[key];
  const { data, error } = await supabase.from('platform_texts')
    .upsert({ key, value: clean, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select('value');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error('Only the platform owner can change this wording.');
  cache.set(key, Promise.resolve(clean));
  return clean;
}

/** Is the signed-in person the platform owner? (Only decides whether to show the pencil - the database enforces it.) */
export function isPlatformOwner(): Promise<boolean> {
  return checkInfoTipOwner().catch(() => false);
}
