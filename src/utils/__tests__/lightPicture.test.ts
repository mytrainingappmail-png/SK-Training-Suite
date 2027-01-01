import { describe, expect, it } from 'vitest';
import { canLighten, lightName, lightPicture, lightSize, worthKeeping } from '../lightPicture';

describe('lighter pictures', () => {
  it('keeps the shape and never makes a picture bigger', () => {
    expect(lightSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(lightSize(1000, 4000, 2000)).toEqual({ width: 500, height: 2000 });
    expect(lightSize(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });

  it('only touches PNG and JPEG', () => {
    expect(['image/png', 'image/jpeg', 'image/jpg'].map(canLighten)).toEqual([true, true, true]);
    expect(['image/gif', 'image/svg+xml', 'image/webp', 'application/pdf'].map(canLighten)).toEqual([false, false, false, false]);
  });

  it('keeps the new file only when it is clearly smaller', () => {
    expect(worthKeeping(1000, 200)).toBe(true);
    expect(worthKeeping(1000, 900)).toBe(false);
    expect(worthKeeping(1000, 0)).toBe(false);
  });

  it('renames to .webp', () => {
    expect(lightName('Sales Poster.final.png')).toBe('Sales Poster.final.webp');
    expect(lightName('photo')).toBe('photo.webp');
  });

  it('hands other files back untouched', async () => {
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    expect(await lightPicture(gif)).toBe(gif);
  });
});
