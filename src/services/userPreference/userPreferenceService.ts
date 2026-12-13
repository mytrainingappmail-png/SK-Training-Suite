// Per-person settings that follow the person to any device.
// The server copy (user_preferences) is the real one; a same-browser copy in localStorage lets the screen show the
// setting instantly and keeps things working if the server cannot be reached or the person is on the legacy login.
// A value found only in this browser (saved by an older version of the app) is moved to the server the first time.

import { fetchPreference, hasAuthSession, upsertPreference } from '../../repositories/userPreference/userPreferenceRepository';
import type { PreferenceDefinition, ReminderWording } from '../../types/userPreference';

function readLocal(localKey: string): unknown {
  try {
    const raw = localStorage.getItem(localKey);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function writeLocal(localKey: string, value: unknown): void {
  try {
    localStorage.setItem(localKey, JSON.stringify(value));
  } catch {
    // storage full / blocked - the server copy still exists
  }
}

/** The same-browser copy, for showing something immediately. */
export function readCachedPreference<T>(def: PreferenceDefinition<T>): T | null {
  return def.parse(readLocal(def.localKey));
}

/** The server copy (falls back to the same-browser copy when the server cannot be used). */
export async function loadPreference<T>(def: PreferenceDefinition<T>): Promise<T | null> {
  const cached = readCachedPreference(def);
  try {
    if (!(await hasAuthSession())) return cached;
    const stored = await fetchPreference(def.key);
    if (stored.found) {
      const value = def.parse(stored.value);
      if (value !== null) writeLocal(def.localKey, value);
      return value;
    }
    // nothing on the server yet: move this browser's copy up so other devices see it too
    if (cached !== null) await upsertPreference(def.key, cached);
    return cached;
  } catch (e) {
    console.warn(`[userPreference] could not load "${def.key}":`, e instanceof Error ? e.message : e);
    return cached;
  }
}

/** Saves to this browser immediately and to the server. Never throws. Returns false when the server copy was not saved. */
export async function savePreference<T>(def: PreferenceDefinition<T>, value: T): Promise<boolean> {
  writeLocal(def.localKey, value);
  try {
    if (!(await hasAuthSession())) return false;
    await upsertPreference(def.key, value);
    return true;
  } catch (e) {
    console.warn(`[userPreference] could not save "${def.key}":`, e instanceof Error ? e.message : e);
    return false;
  }
}

// ── The settings themselves ─────────────────────────────────────────────────

function parseStringList(raw: unknown): string[] | null {
  return Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? (raw as string[]) : null;
}

function parseReminderWording(raw: unknown): ReminderWording | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  return typeof r.title === 'string' && typeof r.message === 'string' ? { title: r.title, message: r.message } : null;
}

/** Admin Dashboard: the extra Quick Action buttons the person added. */
export const DASHBOARD_QUICK_ACTIONS_PREF: PreferenceDefinition<string[]> = {
  key: 'dashboard.customQuickActions',
  localKey: 'dashboardCustomQuickActions',
  parse: parseStringList,
};

/** Pending Tests report: the title and message last used for a reminder. */
export const TEST_REMINDER_WORDING_PREF: PreferenceDefinition<ReminderWording> = {
  key: 'pendingTests.reminderWording',
  localKey: 'pendingTestReminder.v1',
  parse: parseReminderWording,
};

/** Customer Directory: the owner's wording for a payment reminder to a company (only the message is used). */
export const PAYMENT_REMINDER_WORDING_PREF: PreferenceDefinition<ReminderWording> = {
  key: 'platform.paymentReminderWording',
  localKey: 'paymentReminder.v1',
  parse: parseReminderWording,
};
