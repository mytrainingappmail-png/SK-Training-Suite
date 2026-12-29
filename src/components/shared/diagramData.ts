// Diagrams drawn right on the page (platform owner): the shapes on offer and the ready-made layouts.
// All places and sizes are in "percent of the diagram's width", so a diagram keeps its look on any screen.

export interface ShapeSpec { kind: string; x: number; y: number; w: number; h: number; fill: string; text?: string; turn?: number; part?: 'item' | 'link'; box?: 'own' }

export const DIAGRAM_COLORS = ['#1E3A8A', '#2563EB', '#0F766E', '#059669', '#D97706', '#DC2626', '#DB2777', '#7C3AED', '#1E293B', '#FDE047', '#FBCFE8', '#BAE6FD', '#BBF7D0', '#E7D9A8', '#FEF3C7', '#DBEAFE', '#F3E8FF', '#F8FAFC', '#FFFFFF'];

/** kind, name, usual width, height, colour */
const KINDS: [string, string, number, number, string][] = [
  ['rect', 'Box', 26, 14, '#1E3A8A'],
  ['round', 'Rounded box', 26, 14, '#2563EB'],
  ['circle', 'Circle', 20, 20, '#0F766E'],
  ['diamond', 'Diamond', 24, 22, '#D97706'],
  ['triangle', 'Triangle', 26, 22, '#7C3AED'],
  ['pentagon', 'Pentagon', 22, 21, '#DB2777'],
  ['hexagon', 'Hexagon', 26, 20, '#059669'],
  ['star', 'Star', 24, 23, '#D97706'],
  ['plus', 'Plus', 18, 18, '#DC2626'],
  ['arrow-right', 'Arrow right', 16, 9, '#1E293B'],
  ['arrow-left', 'Arrow left', 16, 9, '#1E293B'],
  ['arrow-up', 'Arrow up', 9, 14, '#1E293B'],
  ['arrow-down', 'Arrow down', 9, 14, '#1E293B'],
  ['arrow-both', 'Double arrow', 20, 8, '#1E293B'],
  ['chevron', 'Step arrow', 28, 13, '#2563EB'],
  ['speech', 'Speech bubble', 30, 20, '#2563EB'],
  ['banner', 'Banner', 36, 12, '#DC2626'],
  ['line', 'Line', 30, 1, '#1E293B'],
  ['text', 'Words only', 28, 9, '#1E293B'],
  ['textbox', 'Text box', 30, 12, '#2563EB'],
  ['note', 'Sticky note', 24, 22, '#FDE047'],
  ['pinned', 'Pinned note', 26, 24, '#FBCFE8'],
  ['tape', 'Clear tape', 26, 6, '#E7D9A8'],
];

export const SHAPE_KINDS = KINDS.map(([kind, label, w, h, fill]) => ({ kind, label, w, h, fill }));
export const shapeKind = (kind: string) => SHAPE_KINDS.find((k) => k.kind === kind) ?? SHAPE_KINDS[0];

/** A shape of the "Insert shape" gallery, by its name there. */
export function kindFromLabel(label: string): string {
  const names: Record<string, string> = { rectangle: 'rect', 'rounded rectangle': 'round', 'double arrow': 'arrow-both' };
  const l = label.trim().toLowerCase();
  return names[l] ?? SHAPE_KINDS.find((k) => k.label.toLowerCase() === l)?.kind ?? 'rect';
}

// the corners of the pointed shapes, as in the style sheet - their outline is drawn along these
const CORNERS: Record<string, string> = {
  diamond: '50 0 100 50 50 100 0 50', triangle: '50 0 100 100 0 100', pentagon: '50 0 100 38 82 100 18 100 0 38',
  hexagon: '22 0 78 0 100 50 78 100 22 100 0 50', star: '50 0 62 35 100 36 70 58 81 95 50 73 19 95 30 58 0 36 38 35',
  plus: '34 0 66 0 66 34 100 34 100 66 66 66 66 100 34 100 34 66 0 66 0 34 34 34',
  'arrow-right': '0 28 58 28 58 0 100 50 58 100 58 72 0 72', 'arrow-left': '100 28 42 28 42 0 0 50 42 100 42 72 100 72',
  'arrow-up': '28 100 28 42 0 42 50 0 100 42 72 42 72 100', 'arrow-down': '28 0 28 58 0 58 50 100 100 58 72 58 72 0',
  'arrow-both': '0 50 22 0 22 30 78 30 78 0 100 50 78 100 78 70 22 70 22 100', chevron: '0 0 82 0 100 50 82 100 0 100 14 50',
  speech: '0 0 100 0 100 76 42 76 22 100 24 76 0 76', banner: '0 0 100 0 92 50 100 100 0 100 8 50',
  tape: '0 0 100 0 96 17 100 33 96 50 100 67 96 83 100 100 0 100 4 83 0 67 4 50 0 33 4 17',
};

/** The outline of a pointed shape as a picture laid on it (the half outside the shape is clipped away, leaving 3px). */
export function outlineArt(kind: string, colour: string): string | null {
  const points = CORNERS[kind];
  if (!points) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 100 100"><polygon points="${points}" fill="none" stroke="${colour}" stroke-width="6" vector-effect="non-scaling-stroke"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Writing colour that can be read on a shape of this colour. */
export function inkFor(kind: string, fill: string): string {
  if (fill === 'none') return '#0F172A';
  if (kind === 'textbox' || kind === 'tape' || kind === 'line') return '#0F172A';
  if (kind === 'text') return fill;
  const n = parseInt(fill.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#0F172A' : '#FFFFFF';
}

export function newShape(kind: string, x: number, y: number, extra: Partial<ShapeSpec> = {}): ShapeSpec {
  const k = shapeKind(kind);
  return { kind: k.kind, x, y, w: k.w, h: k.h, fill: k.fill, turn: 0, ...extra };
}
