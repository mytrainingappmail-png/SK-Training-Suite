import { describe, expect, it } from 'vitest';
import { addDays, computeStreaks, lastSevenDays, todayIn, weekdayShort } from './streakMath';

describe('computeStreaks', () => {
  it('counts days in a row ending today', () => {
    const s = computeStreaks(['2026-12-18', '2026-12-19', '2026-12-20'], '2026-12-20');
    expect(s).toMatchObject({ current: 3, best: 3, activeToday: true, totalDays: 3 });
  });
  it('keeps the streak alive when today has nothing yet but yesterday did', () => {
    const s = computeStreaks(['2026-12-18', '2026-12-19'], '2026-12-20');
    expect(s).toMatchObject({ current: 2, activeToday: false });
  });
  it('breaks the streak after a missed day, keeps the best', () => {
    const s = computeStreaks(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-19'], '2026-12-20');
    expect(s.current).toBe(1);
    expect(s.best).toBe(4);
  });
  it('is zero when the last activity is older than yesterday', () => {
    expect(computeStreaks(['2026-12-15'], '2026-12-20').current).toBe(0);
  });
  it('ignores duplicates, future days and junk', () => {
    const s = computeStreaks(['2026-12-20', '2026-12-20', '2026-12-25', 'nope'], '2026-12-20');
    expect(s).toMatchObject({ current: 1, best: 1, totalDays: 1 });
  });
  it('crosses a month and year end', () => {
    expect(computeStreaks(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01').current).toBe(3);
  });
  it('handles no activity', () => {
    expect(computeStreaks([], '2026-12-20')).toEqual({ current: 0, best: 0, activeToday: false, totalDays: 0 });
  });
});

describe('dates', () => {
  it('adds days across a month', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('lists the last seven days oldest first', () => {
    const w = lastSevenDays(['2026-12-20', '2026-12-18'], '2026-12-20');
    expect(w.map((d) => d.day)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(w.filter((d) => d.active).map((d) => d.day)).toEqual(['2026-12-18', '2026-12-20']);
    expect(w[6].isToday).toBe(true);
  });
  it('knows the weekday', () => {
    expect(weekdayShort('2026-12-20')).toBe('Sun');
  });
  it('gives today in a time zone', () => {
    // 20:00 UTC on the 19th is already the 20th in India
    expect(todayIn('Asia/Kolkata', new Date('2026-12-19T20:00:00Z'))).toBe('2026-12-20');
    expect(todayIn('UTC', new Date('2026-12-19T20:00:00Z'))).toBe('2026-12-19');
  });
});
