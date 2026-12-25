// Diagrams drawn right on the page (platform owner): the shapes on offer and the ready-made layouts.
// All places and sizes are in "percent of the diagram's width", so a diagram keeps its look on any screen.

export interface ShapeSpec { kind: string; x: number; y: number; w: number; h: number; fill: string; text?: string; turn?: number }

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

/** Writing colour that can be read on a shape of this colour. */
export function inkFor(kind: string, fill: string): string {
  if (kind === 'textbox' || kind === 'tape' || kind === 'line') return '#0F172A';
  if (kind === 'text') return fill;
  const n = parseInt(fill.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#0F172A' : '#FFFFFF';
}

export function newShape(kind: string, x: number, y: number, extra: Partial<ShapeSpec> = {}): ShapeSpec {
  const k = shapeKind(kind);
  return { kind: k.kind, x, y, w: k.w, h: k.h, fill: k.fill, turn: 0, ...extra };
}

const s = (kind: string, x: number, y: number, w: number, h: number, fill: string, text?: string, turn = 0): ShapeSpec => ({ kind, x, y, w, h, fill, text, turn });

export const READY_DIAGRAMS: { key: string; label: string; height: number; shapes: ShapeSpec[] }[] = [
  { key: 'steps', label: '➡ Steps in a row', height: 22, shapes: [
    s('round', 2, 4, 26, 14, '#1E3A8A', 'Step 1'), s('arrow-right', 29, 7, 7, 8, '#D97706'),
    s('round', 37, 4, 26, 14, '#2563EB', 'Step 2'), s('arrow-right', 64, 7, 7, 8, '#D97706'),
    s('round', 72, 4, 26, 14, '#0F766E', 'Step 3'),
  ] },
  { key: 'down', label: '⬇ Flow downwards', height: 66, shapes: [
    s('round', 28, 2, 44, 14, '#1E3A8A', 'Start'), s('arrow-down', 46, 17, 8, 8, '#D97706'),
    s('round', 28, 26, 44, 14, '#2563EB', 'Next'), s('arrow-down', 46, 41, 8, 8, '#D97706'),
    s('round', 28, 50, 44, 14, '#059669', 'Result'),
  ] },
  { key: 'cycle', label: '🔄 Cycle of four', height: 70, shapes: [
    s('circle', 39, 1, 22, 22, '#1E3A8A', 'Plan'), s('circle', 72, 24, 22, 22, '#0F766E', 'Do'),
    s('circle', 39, 47, 22, 22, '#D97706', 'Check'), s('circle', 6, 24, 22, 22, '#DC2626', 'Act'),
    s('arrow-right', 63, 15, 10, 7, '#1E293B', undefined, 35), s('arrow-left', 63, 49, 10, 7, '#1E293B', undefined, -35),
    s('arrow-left', 27, 49, 10, 7, '#1E293B', undefined, 35), s('arrow-right', 27, 15, 10, 7, '#1E293B', undefined, -35),
  ] },
  { key: 'pyramid', label: '🔺 Three levels', height: 50, shapes: [
    s('round', 34, 2, 32, 14, '#DC2626', 'Top'), s('round', 22, 18, 56, 14, '#D97706', 'Middle'), s('round', 8, 34, 84, 14, '#1E3A8A', 'Base'),
  ] },
  { key: 'hub', label: '✳ Centre + 4 points', height: 58, shapes: [
    s('line', 22, 17, 30, 0.8, '#1E293B', undefined, 25), s('line', 48, 17, 30, 0.8, '#1E293B', undefined, -25),
    s('line', 22, 41, 30, 0.8, '#1E293B', undefined, -25), s('line', 48, 41, 30, 0.8, '#1E293B', undefined, 25),
    s('circle', 37, 16, 26, 26, '#1E3A8A', 'Main idea'),
    s('round', 2, 4, 28, 13, '#2563EB', 'Point 1'), s('round', 70, 4, 28, 13, '#0F766E', 'Point 2'),
    s('round', 2, 41, 28, 13, '#D97706', 'Point 3'), s('round', 70, 41, 28, 13, '#7C3AED', 'Point 4'),
  ] },
  { key: 'compare', label: '⚖ Compare two', height: 46, shapes: [
    s('banner', 3, 2, 44, 11, '#059669', 'Do'), s('banner', 53, 2, 44, 11, '#DC2626', "Don't"),
    s('textbox', 3, 15, 44, 29, '#059669', 'Write here'), s('textbox', 53, 15, 44, 29, '#DC2626', 'Write here'),
  ] },
];
