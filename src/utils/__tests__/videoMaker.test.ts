import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../videoMaker';

describe('video timeline', () => {
  it('puts the scenes one after another with a breath around the voice', () => {
    const { items, total } = buildTimeline([{ seconds: 10 }, { seconds: 5 }]);
    expect(items[0].start).toBe(0);
    expect(items[0].audioStart).toBeCloseTo(0.3);
    expect(items[1].start).toBeCloseTo(items[0].end);
    expect(total).toBeCloseTo(10 + 5 + 2 * 1);
  });

  it('never makes a scene shorter than two seconds of voice', () => {
    const { items } = buildTimeline([{ seconds: 0 }]);
    expect(items[0].end - items[0].start).toBeCloseTo(3);
  });
});
