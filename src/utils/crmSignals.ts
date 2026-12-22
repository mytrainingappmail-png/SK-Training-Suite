// "How long since" and "how long left" for a lead, worked out from dates the database already keeps.

import type { CrmAutomationRule, ScoreFactor, StageOutcome } from '../types/crm';

const MINUTE = 60_000;

/** 45m, 5h 10m, 2d 4h */
export function span(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / MINUTE);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 7 && hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`;
}

export function lastActivityText(at: string | null, now = Date.now()): string {
  if (!at) return 'No activity yet';
  const ms = now - new Date(at).getTime();
  return ms < MINUTE ? 'Last activity just now' : `Last activity ${span(ms)} ago`;
}

/** Hours allowed for the first contact, from the company's own rule; null when the rule is switched off. */
export function replyHours(rules: CrmAutomationRule[]): number | null {
  const rule = rules.find((r) => r.code === 'untouched_sla');
  if (rule && !rule.active) return null;
  return rule?.hours ?? 24;
}

interface Waiting {
  owner_id: string | null;
  assigned_at: string | null;
  last_activity_at: string | null;
  archived_at: string | null;
}

/** Same test the database uses for "not contacted in time": given to someone and nothing logged since. */
export function replyDue(lead: Waiting, outcome: StageOutcome | undefined, hours: number | null): number | null {
  if (hours === null || outcome !== 'open' || lead.archived_at || !lead.owner_id || !lead.assigned_at) return null;
  const assigned = new Date(lead.assigned_at).getTime();
  if (lead.last_activity_at && new Date(lead.last_activity_at).getTime() >= assigned) return null;
  return assigned + hours * 60 * MINUTE;
}

export function replyText(due: number, now = Date.now()): { text: string; late: boolean } {
  return due > now ? { text: `Reply within ${span(due - now)}`, late: false } : { text: `Reply overdue by ${span(now - due)}`, late: true };
}

export const FACTOR_NAMES: Record<ScoreFactor, string> = {
  budget: 'Budget fit', engagement: 'Engagement', buying: 'Buying signals', response: 'Response time',
  timeline: 'Purchase timeline', meeting: 'Meeting participation', visit: 'Site visit activity', followup: 'Follow-up behaviour',
};

export function levelWord(fraction: number): string {
  if (fraction >= 0.8) return 'Very High';
  if (fraction >= 0.6) return 'High';
  if (fraction >= 0.35) return 'Medium';
  return fraction > 0 ? 'Low' : 'None';
}

/** One bar for each thing the company counts (weight above zero). */
export function scoreBars(weights: Partial<Record<ScoreFactor, number>>, fractions: Partial<Record<ScoreFactor, number>>) {
  return (Object.keys(FACTOR_NAMES) as ScoreFactor[])
    .filter((key) => Number(weights[key] ?? 0) > 0)
    .map((key) => {
      const fraction = Math.min(1, Math.max(0, Number(fractions[key] ?? 0)));
      return { key, name: FACTOR_NAMES[key], fraction, level: levelWord(fraction) };
    });
}
