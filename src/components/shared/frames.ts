// Ready-made frames, like PowerPoint's picture styles. A frame is one word kept on the picture, shape or drawing
// (data-frame="gold"); the style sheet draws it, so editor, reader and the little samples on the buttons look alike.

export type FrameKind = 'picture' | 'shape' | 'drawing';

export const FRAMES: Record<FrameKind, [key: string, name: string][]> = {
  picture: [
    ['white', 'White frame'], ['matte', 'Thick white frame'], ['black', 'Black frame'], ['gold', 'Gold frame'],
    ['wood', 'Wooden frame'], ['navy', 'Blue frame'], ['double', 'Double line'], ['shadow', 'Big shadow'],
    ['corner', 'Corner block'], ['rounded', 'Round corners'], ['oval', 'Oval'], ['soft', 'Soft edges'],
    ['tilted', 'Tilted photo'], ['polaroid', 'Instant photo'], ['reflect', 'Reflection'], ['snip', 'Cut corners'],
  ],
  shape: [
    ['white', 'White border'], ['black', 'Black border'], ['gold', 'Gold border'], ['navy', 'Blue border'],
    ['double', 'Double border'], ['shadow', 'Big shadow'], ['corner', 'Corner shadow'], ['glow', 'Glow'], ['reflect', 'Reflection'],
  ],
  drawing: [
    ['white', 'White card'], ['black', 'Black frame'], ['gold', 'Gold frame'], ['navy', 'Blue frame'], ['double', 'Double line'],
    ['shadow', 'Floating card'], ['corner', 'Corner block'], ['rounded', 'Grey panel'], ['sky', 'Blue panel'], ['cream', 'Cream panel'],
  ],
};

export function cleanFrame(kind: FrameKind, value: unknown): string | null {
  return FRAMES[kind].some(([key]) => key === value) ? String(value) : null;
}

/** Picture effects that draw an edge of their own - a picture has either one of these or a frame. */
export const EDGE_EFFECTS = ['shadow', 'glow', 'frame', 'rounded', 'circle', 'soft', 'tilt'];

export function effectsBesideFrame(fx: unknown): string | null {
  return String(fx ?? '').split(' ').filter((k) => k && !EDGE_EFFECTS.includes(k)).join(' ') || null;
}
