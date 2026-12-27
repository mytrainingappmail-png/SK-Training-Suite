import { describe, expect, it } from "vitest";

import { outOf, percentOfMarks, rankByMarks, withOwnTotals } from "../quizRankingService";

const questions = [
  { id: "a", marks: 1 },
  { id: "b", marks: 3 },
  { id: "c", marks: 5 },
  { id: "d", marks: 2, is_hidden: true },
];
const player = (question_ids: string[] | null, marks_earned: number, total_response_time_ms = 1000) => ({ question_ids, marks_earned, correct_count: 1, total_response_time_ms });

describe("players with their own random questions", () => {
  it("measures each one on their own paper, never above 100%", () => {
    const [one, five] = withOwnTotals([player(["b"], 3), player(["c"], 5)], questions);
    // the session's single slot could be question "a" (1 mark): that must not be what anyone is divided by
    expect(percentOfMarks(one, 1, 1)).toBe(100);
    expect(percentOfMarks(five, 1, 1)).toBe(100);
    expect(outOf(five, 1, 1)).toBe(5);
  });

  it("ranks by the share of one's own paper, then by speed", () => {
    const half = player(["c", "b"], 4);
    const full = player(["a"], 1, 2000);
    const fullButFaster = player(["b"], 3, 500);
    expect(rankByMarks(withOwnTotals([half, full, fullButFaster], questions)).map((p) => p.marks_earned)).toEqual([3, 1, 4]);
  });

  it("changes nothing when everyone had the same paper", () => {
    const list = [player(null, 1), player(null, 8)];
    const same = withOwnTotals(list, questions);
    expect(same).toBe(list);
    expect(percentOfMarks(same[1], 3, 9)).toBe(89);
    expect(rankByMarks(same).map((p) => p.marks_earned)).toEqual([8, 1]);
  });
});
