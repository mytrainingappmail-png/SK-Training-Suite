import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRAMES, cleanFrame, effectsBesideFrame, type FrameKind } from '../../components/shared/frames';

describe('ready frames', () => {
  it('keeps only frames that exist for that kind of thing', () => {
    expect(cleanFrame('picture', 'polaroid')).toBe('polaroid');
    expect(cleanFrame('shape', 'polaroid')).toBeNull();
    expect(cleanFrame('drawing', 'sky')).toBe('sky');
    expect(cleanFrame('picture', '"><script>')).toBeNull();
  });
  it('takes off the effects that draw their own edge, keeps the colour ones', () => {
    expect(effectsBesideFrame('sepia frame tilt')).toBe('sepia');
    expect(effectsBesideFrame('circle')).toBeNull();
  });
  it('has a style for every frame offered', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const prefix: Record<FrameKind, string> = { picture: ':is(img, .thumb-picture)', shape: ':is([data-shape], .thumb-shape)', drawing: ':is([data-diagram], .thumb-drawing)' };
    (Object.keys(FRAMES) as FrameKind[]).forEach((kind) => FRAMES[kind].forEach(([key]) => expect(css, `${kind} ${key}`).toContain(`${prefix[kind]}[data-frame="${key}"]`)));
  });
});
