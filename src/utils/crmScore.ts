// What a lead score means. The number itself (0-100) is worked out in the database from the company's weights.

import type { ActivityType, StageOutcome, TaskType } from '../types/crm';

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

export type StepAction =
  | { kind: 'activity'; type: ActivityType; label: string }
  | { kind: 'task'; type: TaskType; label: string }
  | { kind: 'follow_up'; label: string }
  | { kind: 'edit'; label: string };

const call: StepAction = { kind: 'activity', type: 'outbound_call', label: 'Log call' };
const task = (type: TaskType, label: string): StepAction => ({ kind: 'task', type, label });
const note = (type: ActivityType, label: string): StepAction => ({ kind: 'activity', type, label });
const followUp: StepAction = { kind: 'follow_up', label: 'Set follow-up' };

const BY_STAGE: Record<string, [string, StepAction]> = {
  new: ['Call the customer', call],
  attempted: ['Call again or send a WhatsApp message', call],
  connected: ['Confirm budget and requirement', { kind: 'edit', label: 'Update requirement' }],
  qualified: ['Fix a meeting or a site visit', task('site_visit', 'Schedule Site Visit')],
  follow_up: ['Follow up and fix a visit', task('site_visit', 'Schedule Site Visit')],
  f2f: ['Hold the meeting, then plan a site visit', task('f2f', 'Schedule F2F')],
  vc: ['Hold the video meeting, then plan a site visit', task('vc', 'Schedule VC')],
  site_visit: ['Confirm the visit with the customer', call],
  site_visit_done: ['Take feedback and start the price talk', note('feedback', 'Add feedback')],
  revisit: ['Confirm the revisit', call],
  revisit_done: ['Start the price talk', note('negotiation', 'Add price talk')],
  negotiation: ['Share the final offer and close', note('negotiation', 'Add price talk')],
  booking: ['Complete the booking papers', task('booking_follow_up', 'Add booking task')],
};

/** What to do next, and the button that starts it (none when there is nothing to do). */
export function nextStep(s: Situation, now = new Date()): { text: string; action: StepAction | null } {
  if (s.lostPending) return { text: 'Waiting for team leader approval', action: null };
  if (s.outcome === 'won') return { text: 'Stay in touch and ask for referrals', action: task('call_back', 'Add Task') };
  if (s.outcome !== 'open') return { text: 'No action needed', action: null };
  if (s.followUpAt && new Date(s.followUpAt) < now) return { text: 'Do the overdue follow-up now', action: call };
  const known = BY_STAGE[s.stageCode ?? ''];
  if (known) return { text: known[0], action: known[1] };
  return { text: s.followUpAt ? 'Follow up on the set date' : 'Set the next follow-up date', action: followUp };
}

export const nextAction = (s: Situation, now = new Date()): string => nextStep(s, now).text;

export function followUpPriority(score: number, s: Pick<Situation, 'outcome' | 'followUpAt'>, now = new Date()): 'High' | 'Medium' | 'Low' | '-' {
  if (s.outcome !== 'open') return '-';
  const late = !!s.followUpAt && new Date(s.followUpAt) < now;
  if (score >= 80 || (late && score >= 60)) return 'High';
  if (score >= 40 || late) return 'Medium';
  return 'Low';
}
