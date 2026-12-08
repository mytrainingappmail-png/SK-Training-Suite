import { describe, expect, it } from 'vitest';
import { pickFromCourse } from './dailyPick';
import type { PickLesson } from './dailyPick';

const words = (n: number) => `<p>${'word '.repeat(n)}</p>`;
const lesson = (id: string, extra: Partial<PickLesson> = {}): PickLesson => ({ id, title: id, type: 'text', content: words(200), parts: [], minutes: 3, manual: false, ...extra });
const parts = [{ id: 'main', title: '', html: '' }, { id: 'a', title: 'First', html: words(400) }, { id: 'b', title: 'Second', html: words(600) }];

describe('today\'s reading', () => {
  it('takes the first unfinished lesson', () => {
    expect(pickFromCourse([lesson('one'), lesson('two')], new Set(['one']), new Map(), 200)?.lessonId).toBe('two');
  });
  it('opens the next unread part once the lesson was started', () => {
    const pick = pickFromCourse([lesson('one', { parts })], new Set(), new Map([['one', new Set(['a'])]]), 200);
    expect(pick).toMatchObject({ partId: 'b', partLabel: 'Part 2 · Second', minutes: 3, started: true });
  });
  it('starts a fresh lesson at its beginning', () => {
    expect(pickFromCourse([lesson('one', { parts })], new Set(), new Map(), 200)).toEqual({ lessonId: 'one', lessonTitle: 'one', minutes: 6, started: false });
  });
  it('steps over an optional test', () => {
    expect(pickFromCourse([lesson('t', { type: 'quiz' }), lesson('two')], new Set(), new Map(), 200)?.lessonId).toBe('two');
  });
  it('offers nothing when a compulsory test is next or everything is done', () => {
    expect(pickFromCourse([lesson('t', { type: 'quiz', blocks: true }), lesson('two')], new Set(), new Map(), 200)).toBeNull();
    expect(pickFromCourse([lesson('one')], new Set(['one']), new Map(), 200)).toBeNull();
  });
});
