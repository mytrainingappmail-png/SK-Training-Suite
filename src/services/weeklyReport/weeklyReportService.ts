// Reports -> Weekly report: what each person did in one week (Monday to Sunday), and what is still waiting.

export type ActivityKind = 'lesson' | 'page' | 'attempt' | 'passed' | 'certificate';
export interface Activity { employeeId: string; kind: ActivityKind; at: string }
export interface WeekPerson { id: string; name: string; code: string; branch: string }
export interface WeekRow extends WeekPerson {
  lessons: number;
  pages: number;
  attempts: number;
  passed: number;
  certificates: number;
  pending: number;
  overdue: number;
  activeDays: number;
}

/** Monday 00:00 of the week `offset` weeks from the current one (0 = this week, -1 = last week). */
export function weekStart(offset: number, now: Date = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}
export function weekEnd(start: Date): Date {
  const d = new Date(start);
  d.setDate(d.getDate() + 7);
  return d;
}
export function weekLabel(start: Date): string {
  const last = new Date(start);
  last.setDate(last.getDate() + 6);
  const f = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `${f(start)} - ${f(last)} ${last.getFullYear()}`;
}

export function buildWeekRows(people: WeekPerson[], activities: Activity[], pending: { employeeId: string; overdue: boolean }[], start: Date): WeekRow[] {
  const from = start.getTime();
  const to = weekEnd(start).getTime();
  const rows = new Map<string, WeekRow>(people.map((p) => [p.id, { ...p, lessons: 0, pages: 0, attempts: 0, passed: 0, certificates: 0, pending: 0, overdue: 0, activeDays: 0 }]));
  const days = new Map<string, Set<string>>();
  for (const a of activities) {
    const row = rows.get(a.employeeId);
    const at = Date.parse(a.at);
    if (!row || !(at >= from && at < to)) continue;
    if (a.kind === 'lesson') row.lessons += 1;
    else if (a.kind === 'page') row.pages += 1;
    else if (a.kind === 'attempt') row.attempts += 1;
    else if (a.kind === 'passed') row.passed += 1;
    else row.certificates += 1;
    days.set(a.employeeId, (days.get(a.employeeId) ?? new Set()).add(new Date(at).toDateString()));
  }
  for (const p of pending) {
    const row = rows.get(p.employeeId);
    if (row) { row.pending += 1; if (p.overdue) row.overdue += 1; }
  }
  for (const [id, set] of days) rows.get(id)!.activeDays = set.size;
  return [...rows.values()].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

const score = (r: WeekRow) => r.certificates * 20 + r.passed * 10 + r.lessons * 2 + r.pages + r.attempts;

export function weekTotals(rows: WeekRow[]) {
  return {
    people: rows.length,
    active: rows.filter((r) => r.activeDays > 0).length,
    passed: rows.reduce((n, r) => n + r.passed, 0),
    learned: rows.reduce((n, r) => n + r.lessons + r.pages, 0),
    certificates: rows.reduce((n, r) => n + r.certificates, 0),
    overdue: rows.reduce((n, r) => n + r.overdue, 0),
  };
}

/** The short text for sharing on WhatsApp. */
export function weekSummaryText(rows: WeekRow[], label: string): string {
  const t = weekTotals(rows);
  const top = rows.filter((r) => r.activeDays > 0).slice(0, 3);
  const idle = rows.filter((r) => r.activeDays === 0);
  return [
    `*Weekly training report* (${label})`,
    `Active: ${t.active} of ${t.people}`,
    `Lessons and pages completed: ${t.learned}`,
    `Tests passed: ${t.passed}`,
    `Certificates: ${t.certificates}`,
    `Overdue tests: ${t.overdue}`,
    ...(top.length ? ['', '*Top this week*', ...top.map((r, i) => `${i + 1}. ${r.name}`)] : []),
    ...(idle.length ? ['', `*No activity (${idle.length})*`, idle.slice(0, 15).map((r) => r.name).join(', ') + (idle.length > 15 ? ` and ${idle.length - 15} more` : '')] : []),
  ].join('\n');
}
