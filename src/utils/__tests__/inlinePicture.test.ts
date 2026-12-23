import { describe, expect, it } from 'vitest';
import { cleanInlineEm, cleanInlineLine, cleanInlineFit, cleanInlineWidth, inlineResize, DEFAULT_INLINE_EM, INLINE_PICTURE_SIZES } from '../../components/shared/inlinePicture';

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
    expect(cleanInlineEm(500)).toBe(30);
  });

  it('rounds nudges to one decimal so the "+" and "-" buttons stay tidy', () => {
    expect(cleanInlineEm(1.6 + 0.2)).toBe(1.8);
    expect(cleanInlineEm(1.2 - 0.2)).toBe(1);
  });

  it('offers sizes in ascending order', () => {
    const sizes = INLINE_PICTURE_SIZES.map((s) => s.em);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
  });

  it('changes only the side that is pulled', () => {
    const start = { width: 40, height: 20 };
    expect(inlineResize('width', start, 40, 15, 10, false)).toEqual({ em: 2, w: 8 });
    expect(inlineResize('height', start, 40, 20, 10, false)).toEqual({ em: 4, w: 4 });
  });

  it('keeps the shape when the corner is pulled', () => {
    const start = { width: 40, height: 20 };
    expect(inlineResize('both', start, 40, 0, 10, false)).toEqual({ em: 4, w: null });
    expect(inlineResize('both', start, 40, 0, 10, true)).toEqual({ em: 4, w: 8 });
    expect(inlineResize('both', start, -500, -500, 10, false).em).toBe(0.6);
  });

  it('has no width until one is set by hand', () => {
    expect(cleanInlineWidth(null)).toBeNull();
    expect(cleanInlineWidth('abc')).toBeNull();
    expect(cleanInlineWidth('5.25')).toBe(5.3);
    expect(cleanInlineWidth(999)).toBe(60);
  });

  it('knows the two ways of fitting a box, and shows old cut pictures whole', () => {
    expect(cleanInlineFit('width')).toBe('width');
    expect(cleanInlineFit('stretch')).toBe('stretch');
    expect(cleanInlineFit('box')).toBe('width');
    expect(cleanInlineFit('huge')).toBeNull();
  });

  it('only accepts the three line positions', () => {
    expect(cleanInlineLine('top')).toBe('top');
    expect(cleanInlineLine('bottom')).toBe('bottom');
    expect(cleanInlineLine('middle')).toBe('middle');
    expect(cleanInlineLine('sideways')).toBe('middle');
    expect(cleanInlineLine(undefined)).toBe('middle');
  });
});
