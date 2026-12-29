import { describe, expect, it } from 'vitest';
import { clipTime, placeMedia } from '../videoBackground';
import { sceneAt } from '../videoMaker';

const W = 1280;
const H = 720;

describe('video backgrounds', () => {
  it('repeats a short clip while the voice goes on', () => {
    expect(clipTime(3, 8)).toBeCloseTo(3);
    expect(clipTime(19, 8)).toBeCloseTo(3);
    expect(clipTime(-1, 8)).toBe(0);
    expect(clipTime(5, 0)).toBe(0);
  });

  it('fills the screen with a picture of the screen shape', () => {
    expect(placeMedia(1920, 1080, W, H, true)).toEqual({ cover: true, x: 0, y: 0, w: W, h: H });
  });

  it('never cuts a picture of another shape', () => {
    for (const [sw, sh] of [[900, 1600], [1000, 1000], [1600, 1200], [3000, 2000], [3000, 800]]) {
      for (const words of [true, false]) {
        const p = placeMedia(sw, sh, W, H, words);
        expect(p.cover).toBe(false);
        expect(p.x).toBeGreaterThanOrEqual(-0.01);
        expect(p.y).toBeGreaterThanOrEqual(-0.01);
        expect(p.x + p.w).toBeLessThanOrEqual(W + 0.01);
        expect(p.y + p.h).toBeLessThanOrEqual(H + 0.01);
        expect(p.w / p.h).toBeCloseTo(sw / sh);
      }
    }
  });

  it('keeps a tall or square picture clear of the words', () => {
    for (const [sw, sh] of [[900, 1600], [1000, 1000]]) {
      expect(placeMedia(sw, sh, W, H, true).x).toBeGreaterThanOrEqual(720);
    }
  });

  it('knows which scene is on screen', () => {
    const items = [{ start: 0, end: 4, audioStart: 0.3 }, { start: 4, end: 9, audioStart: 4.3 }];
    expect(sceneAt(items, -1)).toBe(0);
    expect(sceneAt(items, 3.9)).toBe(0);
    expect(sceneAt(items, 4)).toBe(1);
    expect(sceneAt(items, 50)).toBe(1);
  });
});
