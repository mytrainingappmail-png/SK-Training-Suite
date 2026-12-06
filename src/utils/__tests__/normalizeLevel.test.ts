import { describe, expect, it } from 'vitest';
import { normalizeLevel } from '../../types/course';

describe('normalizeLevel', () => {
  it('accepts the three levels in any spelling', () => {
    expect(normalizeLevel('beginner')).toBe('beginner');
    expect(normalizeLevel('Intermediate')).toBe('intermediate');
    expect(normalizeLevel(' ADVANCED ')).toBe('advanced');
  });
  it('takes the starting level of a range', () => {
    expect(normalizeLevel('Beginner to Intermediate')).toBe('beginner');
    expect(normalizeLevel('Intermediate - Advanced')).toBe('intermediate');
  });
  it('falls back to beginner for empty or unknown values', () => {
    expect(normalizeLevel(null)).toBe('beginner');
    expect(normalizeLevel(undefined)).toBe('beginner');
    expect(normalizeLevel('')).toBe('beginner');
    expect(normalizeLevel('expert')).toBe('beginner');
  });
});
