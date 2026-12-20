// The ON/OFF switches of the reading extras for this company (table learning_settings; the platform owner sets them in
// Company Controls). Read once per page load; if it cannot be read everything stays on.

import { supabase } from '../../lib/supabase';

export interface LearningSettings { quickCheck: boolean; celebration: boolean; dailyCard: boolean; streak: boolean; tasks: boolean; rating: boolean; revision: boolean }

export const ALL_ON: LearningSettings = { quickCheck: true, celebration: true, dailyCard: true, streak: true, tasks: true, rating: true, revision: true };

let cache: Promise<LearningSettings> | null = null;

export function loadLearningSettings(): Promise<LearningSettings> {
  if (!cache) {
    cache = Promise.resolve(supabase.from('learning_settings').select('quick_check_enabled, celebration_enabled, daily_card_enabled, streak_enabled, tasks_enabled, rating_enabled, revision_enabled').maybeSingle())
      .then(({ data, error }) => {
        if (error) cache = null;
        const row = data as { quick_check_enabled?: boolean; celebration_enabled?: boolean; daily_card_enabled?: boolean; streak_enabled?: boolean; tasks_enabled?: boolean; rating_enabled?: boolean; revision_enabled?: boolean } | null;
        return row
          ? { quickCheck: row.quick_check_enabled !== false, celebration: row.celebration_enabled !== false, dailyCard: row.daily_card_enabled !== false, streak: row.streak_enabled !== false, tasks: row.tasks_enabled !== false, rating: row.rating_enabled !== false, revision: row.revision_enabled !== false }
          : ALL_ON;
      })
      .catch(() => { cache = null; return ALL_ON; });
  }
  return cache;
}
