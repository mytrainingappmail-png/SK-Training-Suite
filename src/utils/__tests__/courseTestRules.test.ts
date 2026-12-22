import { describe, expect, it } from 'vitest';
import { FINAL_TEST_ORDER, NO_RULES, assessmentPatch, cleanRules, describeRules, testPending } from '../courseTestRules';
import type { GateLesson } from '../courseTestRules';

const lesson = (over: Partial<GateLesson> = {}): GateLesson => ({ lessonType: 'text', displayOrder: 1, assessmentId: 'a', testRequired: true, ...over });
const none = new Set<string>();

describe('course test rules', () => {
  it('reads stored rules safely, unknown or out of range = leave as it is', () => {
    expect(cleanRules(null)).toEqual(NO_RULES);
    expect(cleanRules({ required: true, attempts: 0, minutes: 20, passPercent: '70', shuffleOptions: false }))
      .toEqual({ ...NO_RULES, required: true, minutes: 20, shuffleOptions: false });
  });
  it('changes only the chosen columns of a test', () => {
    expect(assessmentPatch(NO_RULES)).toEqual({});
    expect(assessmentPatch({ ...NO_RULES, required: true, attempts: 2 })).toEqual({ must_pass: true, maximum_attempts: 2 });
  });
  it('tells what will happen', () => {
    expect(describeRules({ ...NO_RULES, required: false, minutes: 10 }, false))
      .toEqual(['Tests are optional', 'Next lesson is NOT locked by tests', 'Time limit: 10 minutes']);
  });
  it('a required, unpassed test is pending', () => {
    expect(testPending(lesson(), none, null)).toBe(true);
    expect(testPending(lesson(), new Set(['a']), null)).toBe(false);
  });
  it('optional tests, the final test and tests nobody can take never lock', () => {
    expect(testPending(lesson({ testRequired: false }), none, null)).toBe(false);
    expect(testPending(lesson({ lessonType: 'quiz', displayOrder: FINAL_TEST_ORDER }), none, null)).toBe(false);
    expect(testPending(lesson(), none, new Set())).toBe(false);
    expect(testPending(lesson({ assessmentId: null }), none, null)).toBe(false);
  });
});
