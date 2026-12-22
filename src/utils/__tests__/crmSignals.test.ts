import { describe, expect, it } from 'vitest';
import { lastActivityText, levelWord, replyDue, replyHours, replyText, scoreBars, span } from '../crmSignals';
import { nextStep } from '../crmScore';

const now = new Date('2026-12-22T10:00:00Z').getTime();
const lead = { owner_id: 'e1', assigned_at: '2026-12-22T08:00:00Z', last_activity_at: null, archived_at: null };

describe('crm signals', () => {
  it('says how long in short words', () => {
    expect(span(45 * 60_000)).toBe('45m');
    expect(span((5 * 60 + 10) * 60_000)).toBe('5h 10m');
    expect(span(2 * 86_400_000 + 4 * 3_600_000)).toBe('2d 4h');
    expect(span(30 * 86_400_000)).toBe('30d');
    expect(lastActivityText(null, now)).toBe('No activity yet');
    expect(lastActivityText('2026-12-22T08:00:00Z', now)).toBe('Last activity 2h ago');
  });

  it('counts down to the first contact and stops once something is logged', () => {
    const due = replyDue(lead, 'open', 24)!;
    expect(replyText(due, now)).toEqual({ text: 'Reply within 22h', late: false });
    expect(replyText(due, due + 3_600_000)).toEqual({ text: 'Reply overdue by 1h', late: true });
    expect(replyDue({ ...lead, last_activity_at: '2026-12-22T09:00:00Z' }, 'open', 24)).toBeNull();
    // activity from before a reassignment does not count for the new person
    expect(replyDue({ ...lead, last_activity_at: '2026-12-21T09:00:00Z' }, 'open', 24)).not.toBeNull();
    expect(replyDue(lead, 'lost', 24)).toBeNull();
    expect(replyDue({ ...lead, owner_id: null }, 'open', 24)).toBeNull();
    expect(replyDue(lead, 'open', null)).toBeNull();
  });

  it('follows the company rule for the hours', () => {
    expect(replyHours([])).toBe(24);
    expect(replyHours([{ code: 'untouched_sla', active: true, hours: 2 }])).toBe(2);
    expect(replyHours([{ code: 'untouched_sla', active: false, hours: 2 }])).toBeNull();
  });

  it('shows a bar only for things that count in the score', () => {
    const bars = scoreBars({ budget: 15, visit: 0, response: 10 }, { budget: 1, visit: 1, response: 0.6 });
    expect(bars.map((b) => [b.key, b.level])).toEqual([['budget', 'Very High'], ['response', 'High']]);
    expect(levelWord(0)).toBe('None');
  });

  it('gives the next step a button that fits the stage', () => {
    const open = { outcome: 'open' as const, stageCode: 'qualified', lostPending: false, followUpAt: null };
    expect(nextStep(open).action).toEqual({ kind: 'task', type: 'site_visit', label: 'Schedule Site Visit' });
    expect(nextStep({ ...open, stageCode: 'new' }).action).toEqual({ kind: 'activity', type: 'outbound_call', label: 'Log call' });
    expect(nextStep({ ...open, stageCode: null }).action?.kind).toBe('follow_up');
    expect(nextStep({ ...open, lostPending: true }).action).toBeNull();
    expect(nextStep({ ...open, outcome: 'lost' }).action).toBeNull();
  });
});
