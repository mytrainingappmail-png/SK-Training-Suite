// Badges an employee earns from what they actually did (see my_learning_days). They are worked out on the fly - nothing is
// stored - so changing a threshold here changes it for everybody at once. The wording is English; the numbers are the
// defaults for every company.

import type { Streaks } from './streakMath';

export interface EngagementStats extends Streaks {
  /** Total number of things done, per kind of activity (lesson, reading, induction, project, practice, test). */
  totals: Record<string, number>;
}

export interface BadgeRule {
  id: string;
  icon: string;
  title: string;
  /** What the employee has to do, shown on a locked badge. */
  how: string;
  /** 0..1 progress towards it (1 = earned). */
  progress: (s: EngagementStats) => number;
}

const ratio = (have: number, need: number) => Math.max(0, Math.min(1, have / need));
const total = (s: EngagementStats, ...kinds: string[]) => kinds.reduce((n, k) => n + (s.totals[k] ?? 0), 0);

export const BADGE_RULES: BadgeRule[] = [
  { id: 'streak-3',   icon: '🔥', title: '3-day streak',    how: 'Learn something 3 days in a row',   progress: (s) => ratio(s.best, 3) },
  { id: 'streak-7',   icon: '🔥', title: '7-day streak',    how: 'Learn something 7 days in a row',   progress: (s) => ratio(s.best, 7) },
  { id: 'streak-14',  icon: '⚡', title: '14-day streak',   how: 'Learn something 14 days in a row',  progress: (s) => ratio(s.best, 14) },
  { id: 'streak-30',  icon: '🏅', title: '30-day streak',   how: 'Learn something 30 days in a row',  progress: (s) => ratio(s.best, 30) },
  { id: 'streak-100', icon: '👑', title: '100-day streak',  how: 'Learn something 100 days in a row', progress: (s) => ratio(s.best, 100) },
  { id: 'first-lesson', icon: '📖', title: 'First lesson',  how: 'Finish your first lesson',          progress: (s) => ratio(total(s, 'lesson'), 1) },
  { id: 'lessons-10',   icon: '📚', title: 'Bookworm',      how: 'Finish 10 lessons',                 progress: (s) => ratio(total(s, 'lesson'), 10) },
  { id: 'reader-25',    icon: '👓', title: 'Daily reader',  how: 'Read 25 parts of lessons',          progress: (s) => ratio(total(s, 'reading'), 25) },
  { id: 'tests-5',      icon: '✅', title: 'Test taker',    how: 'Take 5 tests',                      progress: (s) => ratio(total(s, 'test'), 5) },
  { id: 'induction-5',  icon: '🚀', title: 'Quick starter', how: 'Do 5 things in Induction',          progress: (s) => ratio(total(s, 'induction'), 5) },
  { id: 'projects-3',   icon: '🏢', title: 'Project expert', how: 'Complete 3 projects',              progress: (s) => ratio(total(s, 'project'), 3) },
  { id: 'practice-5',   icon: '🎯', title: 'Practice pro',  how: 'Do 5 AI Practice answers',          progress: (s) => ratio(total(s, 'practice'), 5) },
  { id: 'active-30',    icon: '🌟', title: 'Regular learner', how: 'Learn on 30 different days',      progress: (s) => ratio(s.totalDays, 30) },
];

export interface BadgeView extends BadgeRule { earned: boolean; pct: number }

export function evaluateBadges(stats: EngagementStats): BadgeView[] {
  return BADGE_RULES.map((b) => {
    const p = b.progress(stats);
    return { ...b, earned: p >= 1, pct: Math.round(p * 100) };
  });
}
