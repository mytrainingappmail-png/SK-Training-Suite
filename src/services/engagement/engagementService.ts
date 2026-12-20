// Data for the engagement features: learning streak + badges, revision cards, star ratings and the manager's
// "who is behind" list. Everything is read through the database functions made for it (my_learning_days etc.), so an
// employee only ever sees their own activity.

import { supabase } from '../../lib/supabase';
import { evaluateBadges } from './badgeRules';
import type { BadgeView, EngagementStats } from './badgeRules';
import { computeStreaks, myTimeZone, todayIn } from './streakMath';

export interface MyEngagement {
  stats: EngagementStats;
  badges: BadgeView[];
  /** 'YYYY-MM-DD' days with any learning, newest last. */
  days: string[];
  today: string;
  /** What was done today, by kind (used to tick the Today's tasks). */
  todayKinds: Record<string, number>;
}

interface DayRow { day: string; kind: string; n: number }

export async function loadMyEngagement(): Promise<MyEngagement> {
  const tz = myTimeZone();
  const { data, error } = await supabase.rpc('my_learning_days', { p_tz: tz });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as DayRow[];
  const today = todayIn(tz);
  const days = [...new Set(rows.map((r) => r.day))].sort();
  const totals: Record<string, number> = {};
  const todayKinds: Record<string, number> = {};
  for (const r of rows) {
    totals[r.kind] = (totals[r.kind] ?? 0) + r.n;
    if (r.day === today) todayKinds[r.kind] = (todayKinds[r.kind] ?? 0) + r.n;
  }
  const stats: EngagementStats = { ...computeStreaks(days, today), totals };
  return { stats, badges: evaluateBadges(stats), days, today, todayKinds };
}

// ── Revision cards ───────────────────────────────────────────────────────────────────────────────────────────────

export interface RevisionOption { id: string; text: string; correct: boolean }
export interface RevisionCard { questionId: string; text: string; testTitle: string; box: number; options: RevisionOption[] }

export async function loadRevisionDue(limit = 10): Promise<RevisionCard[]> {
  const { data, error } = await supabase.rpc('my_revision_due', { p_tz: myTimeZone(), p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { question_id: string; question_text: string; assessment_title: string; box: number; options: RevisionOption[] | null }[])
    .map((r) => ({ questionId: r.question_id, text: r.question_text, testTitle: r.assessment_title, box: r.box, options: r.options ?? [] }));
}

export async function loadRevisionCount(): Promise<number> {
  const { data, error } = await supabase.rpc('my_revision_count', { p_tz: myTimeZone() });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function saveRevisionAnswer(questionId: string, correct: boolean): Promise<void> {
  const { error } = await supabase.rpc('revision_answer', { p_question_id: questionId, p_correct: correct, p_tz: myTimeZone() });
  if (error) throw new Error(error.message);
}

// ── Ratings ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type RatingKind = 'lesson' | 'induction_day' | 'project' | 'course';
export interface MyRating { stars: number; comment: string }

export async function loadMyRating(kind: RatingKind, itemId: string): Promise<MyRating | null> {
  const { data, error } = await supabase.from('training_ratings').select('stars, comment').eq('kind', kind).eq('item_id', itemId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { stars: (data as MyRating).stars, comment: (data as MyRating).comment ?? '' } : null;
}

export async function saveMyRating(kind: RatingKind, itemId: string, itemTitle: string, employeeId: string, companyId: string, stars: number, comment: string): Promise<void> {
  const { error } = await supabase.from('training_ratings').upsert(
    { kind, item_id: itemId, item_title: itemTitle.slice(0, 200), employee_id: employeeId, company_id: companyId, stars, comment: comment.trim().slice(0, 500), updated_at: new Date().toISOString() },
    { onConflict: 'employee_id,kind,item_id' },
  );
  if (error) throw new Error(error.message);
}

export interface RatingRow { id: string; kind: RatingKind; item_id: string; item_title: string; stars: number; comment: string; created_at: string; employee_id: string }

/** Every rating in the admin's company (row-level security limits it), newest first. */
export async function loadAllRatings(): Promise<RatingRow[]> {
  const out: RatingRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('training_ratings').select('id, kind, item_id, item_title, stars, comment, created_at, employee_id').order('created_at', { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as RatingRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ── Manager: who is behind ───────────────────────────────────────────────────────────────────────────────────────

export interface TeamActivityRow { employeeId: string; lastActive: string | null; activeDays: number }

export async function loadTeamActivity(days = 30): Promise<{ rows: TeamActivityRow[]; today: string }> {
  const tz = myTimeZone();
  const { data, error } = await supabase.rpc('team_learning_activity', { p_tz: tz, p_days: days });
  if (error) throw new Error(error.message);
  return {
    today: todayIn(tz),
    rows: ((data ?? []) as { employee_id: string; last_active: string | null; active_days: number }[])
      .map((r) => ({ employeeId: r.employee_id, lastActive: r.last_active, activeDays: r.active_days ?? 0 })),
  };
}
