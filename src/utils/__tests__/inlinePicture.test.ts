import { describe, expect, it } from 'vitest';
import { cleanInlineEm, cleanInlineLine, DEFAULT_INLINE_EM, INLINE_PICTURE_SIZES } from '../../components/shared/inlinePicture';

describe('small picture inside a line of text', () => {
  it('keeps sensible sizes and falls back to the default for rubbish', () => {
    expect(cleanInlineEm(2.8)).toBe(2.8);
    expect(cleanInlineEm('3')).toBe(3);
    expect(cleanInlineEm(null)).toBe(DEFAULT_INLINE_EM);
    expect(cleanInlineEm('abc')).toBe(DEFAULT_INLINE_EM);
    expect(cleanInlineEm(-4)).toBe(DEFAULT_INLINE_EM);
  });

  it('never lets a picture get tiny or taller than a page', () => {
    expect(cleanInlineEm(0.1)).toBe(0.6);
    expect(cleanInlineEm(500)).toBe(10);
  });

  it('rounds nudges to one decimal so the "+" and "-" buttons stay tidy', () => {
    expect(cleanInlineEm(1.6 + 0.2)).toBe(1.8);
    expect(cleanInlineEm(1.2 - 0.2)).toBe(1);
  });

  it('offers sizes in ascending order', () => {
    const sizes = INLINE_PICTURE_SIZES.map((s) => s.em);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
  });

  it('only accepts the three line positions', () => {
    expect(cleanInlineLine('top')).toBe('top');
    expect(cleanInlineLine('bottom')).toBe('bottom');
    expect(cleanInlineLine('middle')).toBe('middle');
    expect(cleanInlineLine('sideways')).toBe('middle');
    expect(cleanInlineLine(undefined)).toBe('middle');
  });
});
