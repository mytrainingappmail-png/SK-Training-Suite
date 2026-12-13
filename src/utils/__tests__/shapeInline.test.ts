import { describe, expect, it } from 'vitest';
import { inLineEm, isShapeSrc, shapeWithSize } from '../../components/shared/shapeInline';
import { DEFAULT_INLINE_EM } from '../../components/shared/inlinePicture';

const src = `data:image/svg+xml,${encodeURIComponent('<svg preserveAspectRatio="none" viewBox="0 0 100 60" width="160" height="96"><rect width="84" height="60"/></svg>')}`;

describe('shape inside a line of text', () => {
  it('writes the shown size into the shape without touching its drawing', () => {
    const svg = decodeURIComponent(shapeWithSize(src, 40.4, 14).split(',')[1]);
    expect(svg).toContain('width="40" height="14">');
    expect(svg).toContain('<rect width="84" height="60"/>');
  });

  it('keeps a small shape its size and brings a big one down', () => {
    expect(inLineEm(21, 14)).toBe(1.5);
    expect(inLineEm(96, 14)).toBe(DEFAULT_INLINE_EM);
  });

  it('knows a shape from a photo', () => {
    expect(isShapeSrc(src)).toBe(true);
    expect(isShapeSrc('https://example.com/a.png')).toBe(false);
  });
});
