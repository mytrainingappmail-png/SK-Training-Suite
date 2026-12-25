// Writing inside a shape: what a paste becomes, and how the writing is fitted into the shape.

/** Letter size inside a shape, in cqw (percent of the drawing's width, so it looks the same on every screen). */
export const SHAPE_TEXT = 2.6;
export const SHAPE_TEXT_MIN = 1.8;
// when the shape has to grow anyway, the letters stay comfortable to read
const SHAPE_TEXT_GROWN = 2.2;

const round = (n: number) => Math.round(n * 10) / 10;

/** How much of a shape's height the writing can use (the pointed and round shapes have less room). */
const ROOM: Record<string, number> = {
  circle: 0.72, diamond: 0.52, triangle: 0.55, star: 0.45, plus: 0.36, pentagon: 0.75, hexagon: 0.85, speech: 0.68,
  'arrow-right': 0.45, 'arrow-left': 0.45, 'arrow-up': 0.5, 'arrow-down': 0.5, 'arrow-both': 0.4,
};

/**
 * The letter size and height that hold the writing. `need(size)` is how tall the writing is at that size (cqw).
 * A size the writer chose is kept (the shape grows); otherwise the letters shrink a little first, then the shape grows.
 */
export function fitShape(kind: string, height: number, chosen: number, need: (size: number) => number): { size: number; height: number } {
  const room = ROOM[kind] ?? 0.92;
  const holds = (size: number) => need(size) <= height * room;
  let size = chosen > 0 ? chosen : SHAPE_TEXT;
  if (!chosen && !holds(size)) {
    // shrinking only helps if the letters follow the shape's size (words given a fixed size on the toolbar do not)
    if (need(SHAPE_TEXT_MIN) < need(SHAPE_TEXT) * 0.95) {
      while (size > SHAPE_TEXT_MIN && !holds(size)) size = round(size - 0.1);
      if (!holds(size)) size = SHAPE_TEXT_GROWN;
    }
  }
  if (holds(size)) return { size, height };
  return { size, height: Math.ceil((need(size) / room) * 10) / 10 };
}

// ── a written box is exactly as tall as its writing ─────────────────────────

/** The box-like shapes: their height can follow the writing. */
const BOXES = new Set(['rect', 'round', 'textbox', 'speech', 'banner', 'hexagon', 'chevron', 'note', 'pinned']);
export const isWritingBox = (kind: string) => BOXES.has(kind);
/** Letter size of a box with a lot of writing in it. */
export const SHAPE_TEXT_LONG = 2.2;
const PAD = 1.4;

/** A sentence or more (not a label like "Step 1"). */
export const isLongWriting = (text: string, blocks: number) => text.trim().length > 60 || blocks >= 3;

/** Height that holds writing `need` tall: the same small space above and below (more above for a pin, the tail of a bubble). */
export function hugHeight(kind: string, need: number, pin: boolean): number {
  const space = PAD * 2 + (pin || kind === 'pinned' ? 2.4 : 0);
  return Math.ceil(((need + space) / (kind === 'speech' ? 0.76 : 1)) * 10) / 10;
}

// ── the drawing area is exactly as tall as what is drawn in it ───────────────

export interface Placed { y: number; w: number; h: number; turn: number; pin: boolean }
const EDGE = 1;

/** Top and bottom a shape really covers, tilted or not. */
export function shapeBounds(s: Placed): { top: number; bottom: number } {
  const t = (s.turn * Math.PI) / 180;
  const half = (Math.abs(s.w * Math.sin(t)) + Math.abs(s.h * Math.cos(t))) / 2;
  const middle = s.y + s.h / 2;
  return { top: middle - half - (s.pin ? 2 : 0), bottom: middle + half };
}

/** Where a shape has to start (from the left) so that no tilted corner is cut off at either side. */
export function keepInside(x: number, s: Placed): number {
  const t = (s.turn * Math.PI) / 180;
  const half = (Math.abs(s.w * Math.cos(t)) + Math.abs(s.h * Math.sin(t))) / 2;
  if (!s.turn || half > 50) return x;
  const middle = x + s.w / 2;
  return round(Math.min(100 - half, Math.max(half, middle)) - s.w / 2);
}

/** How far to lift the shapes and how tall the area then is - no empty band above or below. */
export function hugDrawing(shapes: Placed[]): { lift: number; height: number } {
  const all = shapes.map(shapeBounds);
  const lift = round(Math.min(...all.map((b) => b.top)) - EDGE);
  return { lift, height: round(Math.max(...all.map((b) => b.bottom)) - lift + EDGE) };
}

// a line that starts with a bullet sign or a number is a point of a list
const BULLET = /^\s*[•●▪◦‣*–-]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,2})[.)]\s+(.*)$/;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Copied plain words as lines, bullet points and numbered points. */
export function textToShapeHtml(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 1 && !BULLET.test(lines[0]) && !NUMBER.test(lines[0])) return esc(lines[0]);
  let out = '';
  let list: 'ul' | 'ol' | null = null;
  const close = () => { if (list) out += `</${list}>`; list = null; };
  for (const line of lines) {
    const number = line.match(NUMBER);
    const bullet = number ? null : line.match(BULLET);
    const kind = number ? 'ol' : bullet ? 'ul' : null;
    if (kind !== list) {
      close();
      if (kind) out += kind === 'ol' && number![1] !== '1' ? `<ol start="${number![1]}">` : `<${kind}>`;
      list = kind;
    }
    out += kind ? `<li><p>${esc(number ? number[2] : bullet![1])}</p></li>` : `<p>${esc(line)}</p>`;
  }
  close();
  return out;
}

// what survives a paste into a shape: how words are stressed and aligned, not the other page's colours and sizes
const KEEP_STYLE = ['font-weight', 'font-style', 'text-decoration', 'text-align'];

/** Copied formatted writing made fit for a shape: lists, lines and bold stay; colours, sizes, boxes and pictures go. */
export function cleanShapeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = doc.body;
  body.querySelectorAll('script, style, meta, link, img, svg, hr, video, audio, iframe, button, input').forEach((el) => el.remove());
  body.querySelectorAll('tr').forEach((tr) => {
    const p = doc.createElement('p');
    p.textContent = Array.from(tr.children).map((c) => c.textContent?.trim()).filter(Boolean).join(' — ');
    tr.replaceWith(p);
  });
  body.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
    const p = doc.createElement('p');
    const strong = doc.createElement('strong');
    strong.append(...Array.from(h.childNodes));
    p.append(strong);
    h.replaceWith(p);
  });
  body.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const kept = KEEP_STYLE.map((k) => [k, el.style.getPropertyValue(k)]).filter(([, v]) => v);
    for (const a of Array.from(el.attributes)) if (a.name !== 'start' && a.name !== 'href') el.removeAttribute(a.name);
    if (kept.length) el.setAttribute('style', kept.map(([k, v]) => `${k}:${v}`).join(';'));
  });
  body.querySelectorAll('font, mark').forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  const blank = (n: ChildNode | null) => !!n && !n.textContent?.trim();
  while (blank(body.firstChild)) body.firstChild!.remove();
  while (blank(body.lastChild)) body.lastChild!.remove();
  return body.innerHTML;
}
