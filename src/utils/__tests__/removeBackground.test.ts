import { describe, expect, it } from 'vitest';
import { removeOuterBackground, removePatch } from '../removeBackground';
import { hasTransparency } from '../imageAlpha';

// 7 x 7: white outside, a black ring, white again in the middle
function ring() {
  const d = new Uint8ClampedArray(7 * 7 * 4);
  for (let y = 0; y < 7; y += 1) for (let x = 0; x < 7; x += 1) {
    const r = Math.max(Math.abs(x - 3), Math.abs(y - 3));
    d.set(r === 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * 7 + x) * 4);
  }
  return d;
}
const alpha = (d: Uint8ClampedArray, x: number, y: number) => d[(y * 7 + x) * 4 + 3];

describe('background remover', () => {
  it('clears the outside only, then a tapped inner patch', () => {
    const d = ring();
    expect(hasTransparency(d)).toBe(false);
    removeOuterBackground(d, 7, 7, 30);
    expect([alpha(d, 0, 0), alpha(d, 6, 3), alpha(d, 1, 3), alpha(d, 3, 3)]).toEqual([0, 0, 255, 255]);
    expect(hasTransparency(d)).toBe(true);
    removePatch(d, 7, 7, 3, 3, 30);
    expect([alpha(d, 3, 3), alpha(d, 2, 2), alpha(d, 1, 1)]).toEqual([0, 0, 255]);
  });
});
