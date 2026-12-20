// Pure helpers for the learning streak. A "day" is a plain 'YYYY-MM-DD' string in the employee's own time zone
// (the database works that out, see my_learning_days), so nothing here depends on the clock of the computer it runs on
// except for deciding what "today" is.

export interface Streaks {
  /** Days in a row ending today - or ending yesterday when nothing has been done yet today (the streak is still alive). */
  current: number;
  best: number;
  activeToday: boolean;
  /** Distinct days with some learning (all time shown). */
  totalDays: number;
}

/** Today's date as 'YYYY-MM-DD' in the given time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** The browser's own time zone (falls back to India time, same as the database). */
export function myTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'; } catch { return 'Asia/Kolkata'; }
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  const t = new Date((dayNumber(day) + n) * 86_400_000);
  return t.toISOString().slice(0, 10);
}

export function computeStreaks(days: string[], today: string): Streaks {
  const set = new Set(days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today));
  const sorted = [...set].sort();
  let best = 0;
  let run = 0;
  let prev = NaN;
  for (const d of sorted) {
    const n = dayNumber(d);
    run = n === prev + 1 ? run + 1 : 1;
    prev = n;
    if (run > best) best = run;
  }
  const activeToday = set.has(today);
  let cursor = activeToday ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) { current += 1; cursor = addDays(cursor, -1); }
  return { current, best, activeToday, totalDays: set.size };
}

/** The last 7 days ending today, oldest first, with whether something was learned on each. */
export function lastSevenDays(days: string[], today: string): { day: string; active: boolean; isToday: boolean }[] {
  const set = new Set(days);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6);
    return { day, active: set.has(day), isToday: day === today };
  });
}

/** 'Mon', 'Tue' ... for a 'YYYY-MM-DD' day. */
export function weekdayShort(day: string): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(dayNumber(day) * 86_400_000).getUTCDay()];
}
