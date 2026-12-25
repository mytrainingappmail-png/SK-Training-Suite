import { describe, expect, it } from 'vitest';
import { columnPixels } from '../../components/shared/tableFit';
import { formatOver, overFromRect, overResize, parseOver } from '../../components/shared/overTable';

describe('table columns with pictures', () => {
  it('gives the picture column its share and lets the words split the rest', () => {
    const px = columnPixels([17, 6, 34], [false, true, false], 800, 0.38);
    expect(px[1]).toBe(304);
    expect(px[0]).toBeLessThan(px[2]);
    expect(px[0] + px[1] + px[2]).toBe(800);
  });
  it('shares by words alone when there is no picture', () => {
    expect(columnPixels([10, 30], [false, false], 800)).toEqual([200, 600]);
  });
});

describe('a shape lying over a table', () => {
  it('keeps its place as percentages of the box, also outside it', () => {
    const o = overFromRect({ left: 180, top: 40, width: 40, height: 20 }, { left: 0, top: 0, width: 200, height: 100 });
    expect(o).toEqual({ x: 100, y: 50, w: 20, h: 10 });
    expect(parseOver(formatOver(o))).toEqual(o);
  });
  it('ignores rubbish and grows around its middle', () => {
    expect(parseOver('a,b')).toBeNull();
    expect(parseOver(null)).toBeNull();
    expect(overResize('width', { x: 50, y: 50, w: 20, h: 10 }, 10, 0, 200)).toEqual({ x: 50, y: 50, w: 30, h: 10 });
  });
});
