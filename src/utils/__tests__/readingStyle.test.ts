import { describe, expect, it } from 'vitest';
import { TEXT_SIZES, USUAL_STYLE, canEnlarge, cleanReadingStyle, hasPhotos, stepSize } from '../readingStyle';

describe('the reader’s own style', () => {
  it('keeps a good choice and drops a spoilt one', () => {
    expect(cleanReadingStyle({ size: 1.3, paper: 'night' })).toEqual({ size: 1.3, paper: 'night' });
    expect(cleanReadingStyle({ size: 40, paper: 'purple' })).toEqual(USUAL_STYLE);
    expect(cleanReadingStyle(null)).toEqual(USUAL_STYLE);
  });

  it('steps the letter size and stops at both ends', () => {
    expect(stepSize(1, 1)).toBe(1.15);
    expect(stepSize(1, -1)).toBe(0.9);
    expect(stepSize(TEXT_SIZES[0], -1)).toBe(TEXT_SIZES[0]);
    expect(stepSize(1.5, 1)).toBe(1.5);
  });

  it('opens photographs only - not shapes, icons or linked pictures', () => {
    const photo = { src: 'https://x/a.webp', width: 300, height: 200, taken: false };
    expect(canEnlarge(photo)).toBe(true);
    expect(canEnlarge({ ...photo, taken: true })).toBe(false);
    expect(canEnlarge({ ...photo, width: 24, height: 24 })).toBe(false);
    expect(canEnlarge({ ...photo, src: 'data:image/svg+xml,%3Csvg%3E' })).toBe(false);
  });

  it('knows whether writing has a photograph in it', () => {
    expect(hasPhotos('<p>a</p><img src="https://x/a.webp">')).toBe(true);
    expect(hasPhotos('<img class="a" src="data:image/png;base64,AAAA">')).toBe(true);
    expect(hasPhotos('<img data-inline="1" src="data:image/svg+xml,%3Csvg%3E">')).toBe(false);
    expect(hasPhotos('<p>no picture</p>')).toBe(false);
  });
});
