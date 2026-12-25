import { describe, expect, it } from 'vitest';
import { hugDrawing, hugHeight, keepInside, isLongWriting, isWritingBox, shapeBounds } from '../../components/shared/shapeFit';
import { inkFor, outlineArt } from '../../components/shared/diagramData';

describe('a written box is as tall as its writing', () => {
  it('leaves the same small space, more for a pin and a speech tail', () => {
    expect(hugHeight('rect', 10, false)).toBe(12.8);
    expect(hugHeight('rect', 10, true)).toBeCloseTo(15.2);
    expect(hugHeight('speech', 10, false)).toBeGreaterThan(16);
  });
  it('only treats a real piece of writing as long', () => {
    expect(isLongWriting('Step 1', 1)).toBe(false);
    expect(isLongWriting('Step 2Friday', 2)).toBe(false);
    expect(isLongWriting('a'.repeat(61), 1)).toBe(true);
    expect(isLongWriting('a b c', 3)).toBe(true);
    expect(isWritingBox('rect')).toBe(true);
    expect(isWritingBox('circle')).toBe(false);
  });
});

describe('the drawing area hugs its shapes', () => {
  const box = { y: 6, w: 20, h: 10, turn: 0, pin: false };
  it('takes away the empty band above and below', () => {
    expect(hugDrawing([box])).toEqual({ lift: 5, height: 12 });
    expect(hugDrawing([{ ...box, y: 1 }, { ...box, y: 15 }])).toEqual({ lift: 0, height: 26 });
  });
  it('keeps a tilted corner from being cut at the side', () => {
    expect(keepInside(0, { ...box, turn: 15 })).toBeGreaterThan(0.5);
    expect(keepInside(0, box)).toBe(0);
  });
  it('makes room for a tilted shape', () => {
    const tilted = shapeBounds({ ...box, turn: 30 });
    expect(tilted.bottom - tilted.top).toBeGreaterThan(18);
  });
});

describe('outline and no colour', () => {
  it('draws pointed shapes along their corners', () => {
    expect(outlineArt('diamond', '#dc2626')).toContain('data:image/svg+xml');
    expect(outlineArt('rect', '#dc2626')).toBeNull();
  });
  it('keeps the writing readable without a colour', () => {
    expect(inkFor('rect', 'none')).toBe('#0F172A');
  });
});
