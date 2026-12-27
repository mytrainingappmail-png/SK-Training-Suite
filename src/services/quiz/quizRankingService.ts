import type { CertEligibility, QuizGrade } from "../../types/quiz";

/** Marks a participant earned: the marks of the questions they got right (an older result without saved answers falls back to its right-answer count). */
export function marksOf(p: { correct_count: number; marks_earned?: number | null }): number {
  return p.marks_earned ?? p.correct_count;
}

/** Set on a player who had their own random questions ("N of M each"). */
export interface OwnTotals {
  own_total_marks?: number;
  own_total_questions?: number;
}

/** When players had different questions, each one is measured against their OWN paper - the same as the server does. */
export function withOwnTotals<P extends { question_ids?: string[] | null }>(
  participants: P[],
  questions: { id: string; marks?: number | null; is_hidden?: boolean }[]
): (P & OwnTotals)[] {
  if (!participants.some((p) => p.question_ids)) return participants;
  const visible = questions.filter((q) => !q.is_hidden);
  return participants.map((p) => {
    const ids = p.question_ids ? new Set(p.question_ids) : null;
    const mine = ids ? visible.filter((q) => ids.has(q.id)) : visible;
    return { ...p, own_total_marks: mine.reduce((sum, q) => sum + (q.marks || 1), 0), own_total_questions: mine.length };
  });
}

/** What a player is marked out of (an older result without marks is by question count, as it always was). */
export function outOf(p: { marks_earned?: number | null } & OwnTotals, totalQuestions: number, totalMarks: number): number {
  return p.marks_earned == null ? p.own_total_questions ?? totalQuestions : p.own_total_marks ?? totalMarks;
}

/** Percentage of the marks this player could have earned. */
export function percentOfMarks(
  p: { correct_count: number; marks_earned?: number | null } & OwnTotals,
  totalQuestions: number,
  totalMarks: number
): number {
  const den = outOf(p, totalQuestions, totalMarks);
  return den === 0 ? 0 : Math.round((marksOf(p) / den) * 100);
}

/** Marks-based rank — deliberately independent of the gamified "score" the live leaderboard sidebar uses (that one stays purely for fun). Ties broken by whoever answered faster overall. */
export function rankByMarks<T extends { correct_count: number; marks_earned?: number | null; total_response_time_ms: number } & OwnTotals>(participants: T[]): T[] {
  // with different papers the share of one's own paper decides; with one paper for all it is the marks, as before
  const standing = (p: T) => {
    const own = p.marks_earned == null ? p.own_total_questions : p.own_total_marks;
    return own ? marksOf(p) / own : marksOf(p);
  };
  return participants
    .slice()
    .sort((a, b) => standing(b) - standing(a) || a.total_response_time_ms - b.total_response_time_ms);
}

/** 1-based rank of one participant within the same marks-based ordering. */
export function findRank<T extends { correct_count: number; marks_earned?: number | null; total_response_time_ms: number }>(
  participants: T[],
  target: T
): number {
  return rankByMarks(participants).findIndex((p) => p === target) + 1;
}

/** A quiz can be set up as a competition (top 1 / top 3) instead of "everyone who passes gets a certificate." */
export function isCertEligible(rank: number, grade: QuizGrade, certEligibility: CertEligibility): boolean {
  if (grade !== "PASS") return false;
  if (certEligibility === "top1") return rank === 1;
  if (certEligibility === "top2") return rank <= 2;
  if (certEligibility === "top3") return rank <= 3;
  return true;
}

export const MEDALS = ["🥇", "🥈", "🥉"];
