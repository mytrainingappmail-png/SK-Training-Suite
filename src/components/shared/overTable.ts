// A shape (or small picture) lying OVER a table - across a border, between two columns, anywhere on it. It takes no room in the text.
// It is kept in one table box, and its place is written as percentages of that box, so it stays put on a phone too:
// "x,y,w,h" - x, y = where its middle is (% of the box, may be below 0 or above 100), w, h = its size (% of the box's WIDTH).

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export interface Over { x: number; y: number; w: number; h: number }
export interface Rect { left: number; top: number; width: number; height: number }

const round = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v * 10) / 10));

export function cleanOver(o: Over): Over {
  return { x: round(o.x, -300, 400), y: round(o.y, -200, 300), w: round(o.w, 2, 600), h: round(o.h, 2, 600) };
}

export function parseOver(value: unknown): Over | null {
  if (typeof value !== 'string') return null;
  const [x, y, w, h] = value.split(',').map(Number);
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0) || !(h > 0)) return null;
  return cleanOver({ x, y, w, h });
}

export function formatOver(o: Over): string {
  const c = cleanOver(o);
  return `${c.x},${c.y},${c.w},${c.h}`;
}

/** Where something shown at `rect` lies, seen from the box `cell`. */
export function overFromRect(rect: Rect, cell: Rect): Over {
  return cleanOver({
    x: ((rect.left + rect.width / 2 - cell.left) / cell.width) * 100,
    y: ((rect.top + rect.height / 2 - cell.top) / cell.height) * 100,
    w: (rect.width / cell.width) * 100,
    h: (rect.height / cell.width) * 100,
  });
}

/** After a round point was pulled (the middle stays where it is, so both sides grow). */
export function overResize(side: 'width' | 'height' | 'both', o: Over, dx: number, dy: number, cellWidth: number): Over {
  const px = (v: number) => (v / 100) * cellWidth;
  let width = px(o.w) + (side === 'height' ? 0 : dx * 2);
  let height = px(o.h) + (side === 'width' ? 0 : dy * 2);
  if (side === 'both') {
    const across = (dx * 2) / (px(o.w) || 1);
    const down = (dy * 2) / (px(o.h) || 1);
    const scale = Math.max(0.1, 1 + (Math.abs(across) > Math.abs(down) ? across : down));
    width = px(o.w) * scale;
    height = px(o.h) * scale;
  }
  return cleanOver({ ...o, w: (Math.max(8, width) / cellWidth) * 100, h: (Math.max(8, height) / cellWidth) * 100 });
}

export function overCss(o: Over): string {
  return `display:block;position:absolute;left:${o.x}%;top:${o.y}%;width:${o.w}%;height:auto;aspect-ratio:${o.w}/${o.h};transform:translate(-50%,-50%);max-width:none;min-width:0;margin:0;z-index:4;object-fit:fill`;
}

/** The table box nearest to a point that is on (or just beside) a table of this page. */
export function cellNear(view: EditorView, x: number, y: number, reach = 20): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestDistance = Infinity;
  view.dom.querySelectorAll('table').forEach((table) => {
    const t = table.getBoundingClientRect();
    if (x < t.left - reach || x > t.right + reach || y < t.top - reach || y > t.bottom + reach) return;
    table.querySelectorAll<HTMLElement>('td, th').forEach((cell) => {
      const r = cell.getBoundingClientRect();
      const distance = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (distance < bestDistance) { best = cell; bestDistance = distance; }
    });
  });
  return best;
}

/** The page position of the table box drawn as `cell`. */
export function cellPosOf(view: EditorView, cell: HTMLElement): number | null {
  const $inside = view.state.doc.resolve(view.posAtDOM(cell, 0));
  for (let d = $inside.depth; d > 0; d -= 1) {
    const name = $inside.node(d).type.name;
    if (name === 'tableCell' || name === 'tableHeader') return $inside.before(d);
  }
  return null;
}

/** Lays a picture over the table, in the box at `cellPos`. `remove` = where it was before. It ends up selected. */
export function putOver(editor: Editor, cellPos: number, attrs: Record<string, unknown>, remove?: { from: number; to: number }): boolean {
  const type = editor.schema.nodes.inlinePicture;
  if (!type) return false;
  const tr = editor.state.tr;
  if (remove) tr.delete(remove.from, remove.to);
  const at = tr.mapping.map(cellPos);
  const cell = tr.doc.nodeAt(at);
  if (!cell) return false;
  // at the end of the last line of words in that box (a new empty line if the box has none)
  let end: number | null = null;
  cell.descendants((node, offset) => { if (node.isTextblock && !node.type.spec.code) end = at + 1 + offset + node.nodeSize - 1; return true; });
  if (end === null) {
    const after = at + cell.nodeSize - 1;
    tr.insert(after, editor.schema.nodes.paragraph.create());
    end = after + 1;
  }
  tr.insert(end, type.create(attrs));
  tr.setSelection(NodeSelection.create(tr.doc, end));
  editor.view.dispatch(tr);
  return true;
}
