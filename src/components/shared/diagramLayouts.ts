// The ready-made diagrams, for any number of boxes. One place works out where every box and arrow goes, so it is used to
// draw a new diagram, to add or take away a box, and to line everything up again after more has been written.
// All places and sizes are in "percent of the diagram's width", like the shapes themselves.

import type { ShapeSpec } from './diagramData';

export interface DiagramLayout {
  key: string;
  label: string;
  /** fewest, most and usual number of boxes */
  min: number; max: number; usual: number;
  /** boxes that always exist (the centre of "Centre + points") */
  lead: number;
  /** written shapes that make one box (a comparison column is a heading and a writing space) */
  per: number;
}

const L = (key: string, label: string, min: number, max: number, usual: number, lead = 0, per = 1): DiagramLayout => ({ key, label, min, max, usual, lead, per });

export const DIAGRAM_LAYOUTS: DiagramLayout[] = [
  L('steps', '➡ Steps in a row', 2, 12, 3),
  L('down', '⬇ Flow downwards', 2, 12, 3),
  L('chevron', '⏩ Arrow steps', 2, 12, 4),
  L('numbered', '🔢 Numbered points', 2, 12, 4),
  L('timeline', '🕒 Timeline', 2, 12, 4),
  L('stairs', '📶 Staircase', 2, 8, 4),
  L('cycle', '🔄 Cycle', 3, 8, 4),
  L('hub', '✳ Centre + points', 2, 8, 4, 1),
  L('pyramid', '🔺 Pyramid', 2, 7, 3),
  L('funnel', '🔻 Funnel', 2, 7, 4),
  L('cards', '🗂 Cards', 2, 12, 4),
  L('compare', '⚖ Compare', 2, 3, 2, 0, 2),
];

export const diagramLayout = (key: string) => DIAGRAM_LAYOUTS.find((l) => l.key === key) ?? null;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const boxCount = (l: DiagramLayout, wanted: number) => clamp(Math.round(wanted) || l.usual, l.min, l.max);
/** How many boxes a diagram with this many written shapes has. */
export const boxesFor = (l: DiagramLayout, shapes: number) => boxCount(l, Math.max(1, Math.ceil((shapes - l.lead) / l.per)));

const COLOURS = ['#1E3A8A', '#2563EB', '#0F766E', '#059669', '#D97706', '#DC2626', '#DB2777', '#7C3AED'];
const hue = (i: number) => COLOURS[i % COLOURS.length];
const ARROW = '#D97706';
const LINE = '#1E293B';
const r = (n: number) => Math.round(n * 10) / 10;

const shape = (part: 'item' | 'link', kind: string, x: number, y: number, w: number, h: number, fill: string, text?: string, turn = 0): ShapeSpec =>
  ({ part, kind, x: r(x), y: r(y), w: r(w), h: r(h), fill, text, turn: r(turn) });
const item = (kind: string, x: number, y: number, w: number, h: number, fill: string, text: string) => shape('item', kind, x, y, w, h, fill, text);
const link = (kind: string, x: number, y: number, w: number, h: number, fill: string, turn = 0, text?: string) => shape('link', kind, x, y, w, h, fill, text, turn);

/** The words a new box starts with. */
export function startWords(key: string, i: number, n: number): string {
  if (key === 'hub') return i === 0 ? 'Main idea' : `Point ${i}`;
  if (key === 'compare') return i % 2 ? 'Write here' : ['Do', "Don't", 'Tip'][i / 2] ?? 'Point';
  if (key === 'pyramid' && n === 3) return ['Top', 'Middle', 'Base'][i];
  if (key === 'cycle' && n === 4) return ['Plan', 'Do', 'Check', 'Act'][i];
  const word = key === 'numbered' || key === 'cards' ? 'Point' : key === 'timeline' || key === 'funnel' ? 'Stage' : key === 'pyramid' ? 'Level' : 'Step';
  return `${word} ${i + 1}`;
}

const perRow = (n: number) => (n <= 4 ? n : n <= 6 || n === 9 ? 3 : 4);

/**
 * The shapes of a ready diagram with `count` boxes. `tall[i]` = the height the i-th box needs for its writing (0 = usual).
 * Boxes come out in reading order; arrows and lines are marked 'link' and are drawn behind them.
 */
export function buildLayout(key: string, count: number, tall: number[] = []): { height: number; shapes: ShapeSpec[] } {
  const layout = diagramLayout(key) ?? DIAGRAM_LAYOUTS[0];
  const n = boxCount(layout, count);
  const items: ShapeSpec[] = [];
  const links: ShapeSpec[] = [];
  const h = (i: number, usual: number) => Math.max(usual, tall[i] ?? 0);
  const words = (i: number) => startWords(layout.key, i, n);
  const most = (from: number, to: number, usual: number) => Math.max(usual, ...tall.slice(from, to));

  if (layout.key === 'steps' || layout.key === 'chevron') {
    const chevron = layout.key === 'chevron';
    const per = perRow(n), gap = chevron ? 1 : 8;
    const w = Math.min(chevron ? 32 : 30, (97 - (per - 1) * gap) / per);
    let y = 1;
    for (let start = 0; start < n; start += per) {
      const inRow = Math.min(per, n - start);
      const rowH = most(start, start + inRow, chevron ? 13 : 14);
      const x0 = 50 - (inRow * w + (inRow - 1) * gap) / 2;
      for (let c = 0; c < inRow; c += 1) {
        const x = x0 + c * (w + gap);
        items.push(item(chevron ? 'chevron' : 'round', x, y, w, rowH, hue(start + c), words(start + c)));
        if (!chevron && c < inRow - 1) links.push(link('arrow-right', x + w + 1, y + rowH / 2 - 3.5, 6, 7, ARROW));
      }
      const more = start + per < n;
      if (more && !chevron) links.push(link('arrow-down', 46, y + rowH + 1, 8, 7, ARROW));
      y += rowH + (more ? (chevron ? 3 : 9) : 0);
    }
  } else if (layout.key === 'down') {
    let y = 1;
    for (let i = 0; i < n; i += 1) {
      const own = h(i, 13);
      items.push(item('round', 24, y, 52, own, hue(i), words(i)));
      if (i < n - 1) links.push(link('arrow-down', 46, y + own + 1, 8, 7, ARROW));
      y += own + 9;
    }
  } else if (layout.key === 'numbered') {
    let y = 1;
    for (let i = 0; i < n; i += 1) {
      const own = h(i, 11);
      links.push(link('circle', 2, y + (own - 11) / 2, 11, 11, hue(i), 0, String(i + 1)));
      items.push(item('round', 15, y, 83, own, hue(i), words(i)));
      y += own + 2.5;
    }
  } else if (layout.key === 'timeline') {
    const centres: number[] = [];
    const bottom = [0, 0];
    let last = -100;
    for (let i = 0; i < n; i += 1) {
      const own = h(i, 12);
      const side = i % 2;
      const y = Math.max(1, last + 8, bottom[side] + 2);
      const mid = y + own / 2;
      centres.push(mid);
      items.push(item('round', side ? 57 : 2, y, 41, own, hue(i), words(i)));
      links.push(link('line', side ? 52 : 43, mid - 0.4, 5, 0.8, LINE));
      bottom[side] = y + own;
      last = y;
    }
    const first = Math.min(...centres), end = Math.max(...centres);
    links.unshift(link('line', 49.6, first, 0.8, Math.max(1, end - first), LINE));
    centres.forEach((mid, i) => links.push(link('circle', 48, mid - 2, 4, 4, hue(i))));
  } else if (layout.key === 'stairs') {
    const w = (97 - (n - 1)) / n;
    const step = n > 5 ? 4 : 6;
    const heights = Array.from({ length: n }, (_, i) => h(i, 14 + i * step));
    const floor = 1 + Math.max(...heights);
    heights.forEach((own, i) => items.push({ ...item('rect', 1.5 + i * (w + 1), floor - own, w, own, hue(i), words(i)), box: 'own' }));
  } else if (layout.key === 'cycle') {
    const w = n <= 4 ? 22 : n <= 6 ? 19 : 16;
    // the ring gets longer downwards when a box holds a lot of writing, so they never lie on each other
    const across = 33, down = Math.max(across, most(0, n, w) * 1.1);
    const rad = (deg: number) => (deg * Math.PI) / 180;
    for (let i = 0; i < n; i += 1) {
      const a = -90 + (i * 360) / n;
      const own = h(i, w);
      items.push(item('circle', 50 + across * Math.cos(rad(a)) - w / 2, down * Math.sin(rad(a)) - own / 2, w, own, hue(i), words(i)));
      const between = a + 180 / n;
      const turn = (Math.atan2(down * Math.cos(rad(between)), -across * Math.sin(rad(between))) * 180) / Math.PI;
      links.push(link('arrow-right', 50 + across * Math.cos(rad(between)) - 4, down * Math.sin(rad(between)) - 3, 8, 6, LINE, turn));
    }
  } else if (layout.key === 'hub') {
    const reachX = 37;
    const tallest = most(1, n + 1, 12);
    const reachY = Math.max(n <= 4 ? 24 : n <= 6 ? 28 : 34, tallest * (n <= 4 ? 0.8 : n <= 6 ? 1.2 : 1.9));
    const middle = h(0, 26);
    items.push(item('circle', 37, -middle / 2, 26, middle, '#1E3A8A', words(0)));
    for (let i = 0; i < n; i += 1) {
      const a = ((-90 - 180 / n + (i * 360) / n) * Math.PI) / 180;
      const px = 50 + reachX * Math.cos(a), py = reachY * Math.sin(a);
      const own = h(i + 1, 12);
      items.push(item('round', px - 13, py - own / 2, 26, own, hue(i + 1), words(i + 1)));
      const length = Math.hypot(px - 50, py);
      links.push(link('line', (50 + px) / 2 - length / 2, py / 2 - 0.4, length, 0.8, LINE, (Math.atan2(py, px - 50) * 180) / Math.PI));
    }
  } else if (layout.key === 'pyramid' || layout.key === 'funnel') {
    let y = 1;
    for (let i = 0; i < n; i += 1) {
      const level = layout.key === 'pyramid' ? i : n - 1 - i;
      const w = 30 + (level * 62) / (n - 1);
      const own = h(i, 12);
      items.push(item('round', 50 - w / 2, y, w, own, hue(i), words(i)));
      y += own + 1.5;
    }
  } else if (layout.key === 'cards') {
    const cols = n === 3 || n > 4 ? 3 : 2;
    const w = (96 - (cols - 1) * 3) / cols;
    let y = 1;
    for (let start = 0; start < n; start += cols) {
      const inRow = Math.min(cols, n - start);
      const rowH = most(start, start + inRow, 18);
      const x0 = 50 - (inRow * w + (inRow - 1) * 3) / 2;
      for (let c = 0; c < inRow; c += 1) items.push(item('textbox', x0 + c * (w + 3), y, w, rowH, hue(start + c), words(start + c)));
      y += rowH + 3;
    }
  } else {
    const w = (94 - (n - 1) * 6) / n;
    const headings = ['#059669', '#DC2626', '#2563EB'];
    const top = Math.max(11, ...Array.from({ length: n }, (_, c) => tall[c * 2] ?? 0));
    for (let c = 0; c < n; c += 1) {
      const x = 3 + c * (w + 6);
      items.push(item('banner', x, 2, w, top, headings[c], words(c * 2)));
      items.push(item('textbox', x, top + 4, w, h(c * 2 + 1, 29), headings[c], words(c * 2 + 1)));
    }
  }

  if (layout.key === 'cycle' || layout.key === 'hub') {
    const top = Math.min(...[...items, ...links].map((s) => s.y));
    [...items, ...links].forEach((s) => { s.y = r(s.y - top + 1); });
  }
  const height = Math.ceil(Math.max(...[...items, ...links].map((s) => s.y + s.h)) + 1);
  return { height, shapes: [...links, ...items] };
}
