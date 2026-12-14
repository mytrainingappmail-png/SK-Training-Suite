// The "design" objects of the drawing board (platform owner): text box, two sticky notes and clear tape, plus writing
// inside a box or circle. Everything is plain SVG, in the board's own units (x / board width).

import type { Annotation } from './ImageAnnotator';

export type DesignType = 'textbox' | 'note' | 'lined' | 'tape';
export const isDesignType = (t: string): t is DesignType => t === 'textbox' || t === 'note' || t === 'lined' || t === 'tape';

export const NOTE_COLORS = ['#FDE047', '#FBCFE8', '#BAE6FD', '#BBF7D0', '#FED7AA', '#E7D9A8'];

/** A page with nothing behind it: the saved picture contains only what was put on it. */
export const CLEAR_BOARD = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="850" data-clear="1"></svg>');
export const isClearBoard = (src: string) => src.includes('data-clear');

const DEFAULTS: Record<DesignType, { w: number; h: number; color: string; text: string }> = {
  textbox: { w: 0.36, h: 0.11, color: '#2563EB', text: 'Type here' },
  note: { w: 0.28, h: 0.26, color: NOTE_COLORS[0], text: 'Note' },
  lined: { w: 0.3, h: 0.28, color: NOTE_COLORS[1], text: 'Remember' },
  tape: { w: 0.3, h: 0.06, color: NOTE_COLORS[5], text: '' },
};

/** A new object with its middle at (cx, cy). */
export function designObject(type: DesignType, cx: number, cy: number, id: string): Annotation {
  const d = DEFAULTS[type];
  return { id, type, color: d.color, sw: 0.0035, x1: cx - d.w / 2, y1: cy - d.h / 2, x2: cx + d.w / 2, y2: cy + d.h / 2, text: d.text, fs: 0.028, bold: true, tilt: type === 'note' ? -2 : 0 };
}

/** Turns a lying tape upright (and back), around its own middle. */
export function turned(a: Annotation): Pick<Annotation, 'x1' | 'y1' | 'x2' | 'y2'> {
  const cx = (a.x1 + a.x2) / 2, cy = (a.y1 + a.y2) / 2;
  const w = Math.abs(a.x2 - a.x1), h = Math.abs(a.y2 - a.y1);
  return { x1: cx - h / 2, y1: cy - w / 2, x2: cx + h / 2, y2: cy + w / 2 };
}

/** Breaks writing into lines that fit; the person's own line breaks are kept. */
export function wrapText(text: string, width: number, fs: number): string[] {
  const max = Math.max(1, Math.floor(width / (fs * 0.56)));
  return text.split('\n').flatMap((para) => {
    const lines: string[] = [];
    let line = '';
    for (let word of para.split(' ')) {
      while (word.length > max) {
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, max));
        word = word.slice(max);
      }
      const next = line ? `${line} ${word}` : word;
      if (next.length > max) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
    return lines;
  });
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150 ? '#0F172A' : '#FFFFFF';
}

/** Writing centred in a box, wrapped to its width. */
export function centredText(a: Annotation, x: number, y: number, w: number, h: number, color: string): string {
  if (!a.text) return '';
  const fs = a.fs ?? 0.028;
  const lines = wrapText(a.text, w - fs, fs);
  const first = y + h / 2 - ((lines.length - 1) * fs * 1.25) / 2 + fs * 0.35;
  return `<text text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fs}" font-weight="${a.bold ? 700 : 500}" fill="${color}">${lines
    .map((l, i) => `<tspan x="${x + w / 2}" y="${first + i * fs * 1.25}">${escapeXml(l) || '&#160;'}</tspan>`).join('')}</text>`;
}

export function designMarkup(a: Annotation): string {
  const x = Math.min(a.x1, a.x2), y = Math.min(a.y1, a.y2), w = Math.abs(a.x2 - a.x1), h = Math.abs(a.y2 - a.y1);
  const shadow = `<rect x="${x + 0.004}" y="${y + 0.006}" width="${w}" height="${h}" fill="#000000" fill-opacity="0.16"/>`;
  let out = '';
  if (a.type === 'textbox') {
    out = a.plain
      ? centredText(a, x, y, w, h, a.color)
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.008" fill="#FFFFFF" stroke="${a.color}" stroke-width="${a.sw}"/>${centredText(a, x, y, w, h, '#0F172A')}`;
  } else if (a.type === 'note') {
    // a square of paper with one corner folded over
    const f = Math.min(w, h) * 0.18;
    out = `${shadow}<path d="M ${x} ${y} H ${x + w} V ${y + h - f} L ${x + w - f} ${y + h} H ${x} Z" fill="${a.color}"/><path d="M ${x + w} ${y + h - f} L ${x + w - f} ${y + h - f} L ${x + w - f} ${y + h} Z" fill="#000000" fill-opacity="0.18"/>${centredText(a, x, y, w, h, readableOn(a.color))}`;
  } else if (a.type === 'lined') {
    // ruled paper held by a red pin
    const rules = [];
    for (let ly = y + 0.06; ly < y + h - 0.015; ly += (a.fs ?? 0.028) * 1.25) rules.push(`<line x1="${x + 0.015}" y1="${ly}" x2="${x + w - 0.015}" y2="${ly}" stroke="#64748B" stroke-opacity="0.35" stroke-width="0.0015"/>`);
    out = `${shadow}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.012" fill="${a.color}"/>${rules.join('')}${centredText(a, x, y + 0.02, w, h - 0.02, readableOn(a.color))}<circle cx="${x + w / 2 + 0.003}" cy="${y + 0.027}" r="0.014" fill="#000000" fill-opacity="0.2"/><circle cx="${x + w / 2}" cy="${y + 0.022}" r="0.014" fill="#DC2626"/><circle cx="${x + w / 2 - 0.004}" cy="${y + 0.018}" r="0.004" fill="#FFFFFF" fill-opacity="0.8"/>`;
  } else if (a.type === 'tape') {
    // see-through tape with torn ends on its short sides
    const flat = w >= h;
    const along = flat ? w : h, across = flat ? h : w;
    const tooth = across * 0.14;
    const P = (l: number, s: number) => (flat ? `${x + l} ${y + s}` : `${x + s} ${y + l}`);
    const pts = [P(0, 0), P(along, 0)];
    for (let i = 1; i <= 6; i += 1) pts.push(P(along - (i % 2 ? tooth : 0), (across * i) / 6));
    pts.push(P(0, across));
    for (let i = 5; i >= 1; i -= 1) pts.push(P(i % 2 ? tooth : 0, (across * i) / 6));
    const words = flat ? centredText(a, x, y, w, h, '#1E293B')
      : a.text ? `<g transform="rotate(-90 ${x + w / 2} ${y + h / 2})">${centredText(a, x + w / 2 - h / 2, y + h / 2 - w / 2, h, w, '#1E293B')}</g>` : '';
    out = `<path d="M ${pts.join(' L ')} Z" fill="${a.color}" fill-opacity="0.55" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="0.0015"/>${words}`;
  }
  return a.tilt ? `<g transform="rotate(${a.tilt} ${x + w / 2} ${y + h / 2})">${out}</g>` : out;
}

/** The smallest rectangle holding every object (tilt included), with a little air around it - in board units. */
export function contentBox(boxes: { x: number; y: number; w: number; h: number; tilt?: number }[], aspect: number): { x: number; y: number; w: number; h: number } {
  let left = 1, top = aspect, right = 0, bottom = 0;
  for (const b of boxes) {
    const r = ((b.tilt ?? 0) * Math.PI) / 180;
    const w = Math.abs(b.w * Math.cos(r)) + Math.abs(b.h * Math.sin(r));
    const h = Math.abs(b.w * Math.sin(r)) + Math.abs(b.h * Math.cos(r));
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    left = Math.min(left, cx - w / 2); right = Math.max(right, cx + w / 2);
    top = Math.min(top, cy - h / 2); bottom = Math.max(bottom, cy + h / 2);
  }
  const pad = 0.012;
  left = Math.max(0, left - pad); top = Math.max(0, top - pad);
  right = Math.min(1, right + pad); bottom = Math.min(aspect, bottom + pad);
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : { x: 0, y: 0, w: 1, h: aspect };
}

/** Writing colour for a shape: white on a dark filled shape, dark on a light or outline-only one. */
export function inkOnShape(svg: string): string {
  const fill = svg.match(/<(?:rect|circle|ellipse|polygon|path)[^>]* fill="(#[0-9a-fA-F]{6})"/)?.[1];
  return fill ? readableOn(fill) : '#0F172A';
}
