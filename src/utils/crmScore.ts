// What a lead score means. The number itself (0-100) is worked out in the database from the company's weights.

import type { StageOutcome } from '../types/crm';

export function temperature(score: number): { label: string; colour: string } {
  if (score >= 80) return { label: 'High Intent', colour: '#16A34A' };
  if (score >= 60) return { label: 'Medium Intent', colour: '#0D9488' };
  if (score >= 40) return { label: 'Low Intent', colour: '#D97706' };
  return { label: 'Cold', colour: '#64748B' };
}

/** A word, not a made-up percentage: it is only an indication. */
export function buyingChance(score: number): string {
  if (score >= 80) return 'High';
  if (score >= 60) return 'Fair';
  if (score >= 40) return 'Low';
  return 'Very low';
}

interface Situation {
  outcome: StageOutcome;
  stageCode: string | null;
  lostPending: boolean;
  followUpAt: string | null;
}

const BY_STAGE: Record<string, string> = {
  new: 'Call the customer',
  attempted: 'Call again or send a WhatsApp message',
  connected: 'Confirm budget and requirement',
  qualified: 'Fix a meeting or a site visit',
  follow_up: 'Follow up and fix a visit',
  f2f: 'Hold the meeting, then plan a site visit',
  vc: 'Hold the video meeting, then plan a site visit',
  site_visit: 'Confirm the visit with the customer',
  site_visit_done: 'Take feedback and start the price talk',
  revisit: 'Confirm the revisit',
  revisit_done: 'Start the price talk',
  negotiation: 'Share the final offer and close',
  booking: 'Complete the booking papers',
};

export function nextAction(s: Situation, now = new Date()): string {
  if (s.lostPending) return 'Waiting for team leader approval';
  if (s.outcome === 'won') return 'Stay in touch and ask for referrals';
  if (s.outcome !== 'open') return 'No action needed';
  if (s.followUpAt && new Date(s.followUpAt) < now) return 'Do the overdue follow-up now';
  return BY_STAGE[s.stageCode ?? ''] ?? (s.followUpAt ? 'Follow up on the set date' : 'Set the next follow-up date');
}

export function followUpPriority(score: number, s: Pick<Situation, 'outcome' | 'followUpAt'>, now = new Date()): 'High' | 'Medium' | 'Low' | '-' {
  if (s.outcome !== 'open') return '-';
  const late = !!s.followUpAt && new Date(s.followUpAt) < now;
  if (score >= 80 || (late && score >= 60)) return 'High';
  if (score >= 40 || late) return 'Medium';
  return 'Low';
}
