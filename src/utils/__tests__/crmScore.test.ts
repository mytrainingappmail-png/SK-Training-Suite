import { describe, expect, it } from 'vitest';
import { buyingChance, followUpPriority, nextAction, temperature } from '../crmScore';

const now = new Date('2026-12-22T10:00:00Z');
const open = { outcome: 'open' as const, stageCode: 'qualified', lostPending: false, followUpAt: null };

describe('crm score', () => {
  it('uses the 80 / 60 / 40 bands', () => {
    expect(temperature(80).label).toBe('High Intent');
    expect(temperature(79).label).toBe('Medium Intent');
    expect(temperature(40).label).toBe('Low Intent');
    expect(temperature(39).label).toBe('Cold');
    expect(buyingChance(60)).toBe('Fair');
  });
  it('suggests the next step', () => {
    expect(nextAction(open, now)).toBe('Fix a meeting or a site visit');
    expect(nextAction({ ...open, followUpAt: '2026-12-21T10:00:00Z' }, now)).toBe('Do the overdue follow-up now');
    expect(nextAction({ ...open, lostPending: true }, now)).toBe('Waiting for team leader approval');
    expect(nextAction({ ...open, outcome: 'lost' }, now)).toBe('No action needed');
    expect(nextAction({ ...open, stageCode: null }, now)).toBe('Set the next follow-up date');
  });
  it('raises priority for strong or late leads', () => {
    expect(followUpPriority(85, open, now)).toBe('High');
    expect(followUpPriority(20, { ...open, followUpAt: '2026-12-21T10:00:00Z' }, now)).toBe('Medium');
    expect(followUpPriority(20, open, now)).toBe('Low');
    expect(followUpPriority(90, { ...open, outcome: 'won' }, now)).toBe('-');
  });
});
