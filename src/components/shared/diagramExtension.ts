// A diagram that lives on the page itself: shapes are dragged and resized like in PowerPoint and you type straight into
// them, so every button of the word toolbar (bold, colour, size, bullets, alignment…) works on that writing. Saved as plain HTML boxes
// placed in "container width" units, so readers see the same picture, scaled to their screen.

import { Node, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import type { ResolvedPos } from '@tiptap/pm/model';
import { inkFor, newShape, type ShapeSpec } from './diagramData';
import { fitShape } from './shapeFit';

const num = (v: unknown, fallback: number) => {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : fallback;
};
const round = (n: number) => Math.round(n * 10) / 10;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function shapeStyle(a: Record<string, unknown>): string {
  const fill = /^#[0-9a-fA-F]{6}$/.test(String(a.fill)) ? String(a.fill) : '#1E3A8A';
  const turn = num(a.turn, 0);
  // letters follow the drawing's width, so what fits while writing fits on every screen
  const fs = num(a.fs, 0);
  // (order: how the boxes follow one another where a phone stacks them - top to bottom, then left to right)
  const letters = fs > 0 ? `;font-size:clamp(5px,${fs}cqw,${Math.round(fs * 7)}px);order:${Math.round(num(a.y, 0)) * 1000 + Math.round(num(a.x, 0))}` : '';
  return `left:${num(a.x, 0)}cqw;top:${num(a.y, 0)}cqw;width:${num(a.w, 20)}cqw;height:${num(a.h, 12)}cqw;--sh:${fill};color:${inkFor(String(a.kind), fill)}${letters}${turn ? `;transform:rotate(${turn}deg)` : ''}`;
}

const shapeDom = (a: Record<string, unknown>): Record<string, string> => ({
  'data-shape': String(a.kind), 'data-x': String(a.x), 'data-y': String(a.y), 'data-w': String(a.w), 'data-h': String(a.h),
  'data-fill': String(a.fill), 'data-turn': String(a.turn ?? 0), ...(Number(a.shadow) ? { 'data-shadow': '1' } : {}),
  ...(num(a.fs, 0) > 0 ? { 'data-fs': String(a.fs) } : {}), ...(num(a.size, 0) > 0 ? { 'data-size': String(a.size) } : {}), ...(num(a.min, 0) > 0 ? { 'data-min': String(a.min) } : {}), style: shapeStyle(a),
});

const attr = (name: string, fallback: string | number) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return v === null ? fallback : typeof fallback === 'number' ? num(v, fallback) : v;
  },
  renderHTML: () => ({}),
});

export const Diagram = Node.create({
  name: 'diagram',
  group: 'block',
  content: 'diagramShape+',
  isolating: true,
  defining: true,
  addAttributes() {
    return { height: { default: 50, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-diagram'), 50), renderHTML: () => ({}) } };
  },
  parseHTML() {
    return [{ tag: 'div[data-diagram]', priority: 100 }];
  },
  renderHTML({ node }) {
    return ['div', { 'data-diagram': String(node.attrs.height), style: `aspect-ratio:100/${node.attrs.height}` }, 0];
  },
});

export const DiagramShape = Node.create({
  name: 'diagramShape',
  // lines, bullet points and numbered points (a saved shape with plain words is read as one line)
  content: '(paragraph | bulletList | orderedList)+',
  isolating: true,
  defining: true,
  priority: 200,
  addAttributes() {
    return {
      kind: { default: 'rect', parseHTML: (el: HTMLElement) => el.getAttribute('data-shape') || 'rect', renderHTML: () => ({}) },
      x: attr('x', 0), y: attr('y', 0), w: attr('w', 26), h: attr('h', 14), fill: attr('fill', '#1E3A8A'), turn: attr('turn', 0), shadow: attr('shadow', 0),
      // fs = letter size in use; size = the size the writer chose (0 = fit the writing by itself)
      // min = the writer's own height, kept while the shape is grown to hold the writing
      fs: attr('fs', 0), size: attr('size', 0), min: attr('min', 0),
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-shape]', priority: 100, contentElement: '[data-shape-text]' }];
  },
  renderHTML({ node }) {
    return ['div', shapeDom(node.attrs), ['div', { 'data-shape-text': '' }, 0]];
  },
  addKeyboardShortcuts() {
    // Ctrl+A selects the writing of this shape only, not the whole page
    return {
      'Mod-a': () => {
        const { state } = this.editor;
        const { $from } = state.selection;
        const depth = shapeDepth($from);
        if (!depth) return false;
        this.editor.view.dispatch(state.tr.setSelection(TextSelection.between(state.doc.resolve($from.start(depth)), state.doc.resolve($from.end(depth)))));
        return true;
      },
    };
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      const text = document.createElement('div');
      text.setAttribute('data-shape-text', '');
      const handle = (kind: 'move' | 'size', label: string, title: string) => {
        const b = document.createElement('span');
        b.setAttribute('data-shape-handle', kind);
        b.setAttribute('contenteditable', 'false');
        b.title = title;
        b.textContent = label;
        return b;
      };
      dom.append(text, handle('move', '✥', 'Hold and drag to move'), handle('size', '⤡', 'Hold and drag to resize'));
      const paint = () => {
        dom.removeAttribute('data-shadow');
        Object.entries(shapeDom(current.attrs)).forEach(([k, v]) => dom.setAttribute(k, v));
        const pos = getPos();
        const { from, to } = editor.state.selection;
        dom.toggleAttribute('data-active', editor.isEditable && pos !== undefined && from > pos && to < pos + current.nodeSize);
      };
      paint();
      editor.on('selectionUpdate', paint);

      // after the writing (or the shape's size) changes: smaller letters, then a taller shape, so nothing spills out
      let waiting = 0;
      const fit = () => {
        waiting = 0;
        const pos = getPos();
        const canvas = dom.closest('[data-diagram]') as HTMLElement | null;
        if (!editor.isEditable || pos === undefined || !canvas || current.attrs.kind === 'line') return;
        const unit = canvas.getBoundingClientRect().width / 100;
        if (!unit) return;
        const before = dom.style.fontSize;
        const need = (size: number) => {
          dom.style.fontSize = `${size * unit}px`;
          return text.offsetHeight / unit;
        };
        const height = num(current.attrs.h, 12);
        const own = num(current.attrs.min, 0) || height;
        const got = fitShape(String(current.attrs.kind), own, num(current.attrs.size, 0), need);
        dom.style.fontSize = before;
        const min = got.height > own ? own : 0;
        // a shape that was written in carries its letter size (an empty one keeps none)
        const fs = current.textContent ? got.size : num(current.attrs.fs, 0);
        if (fs === num(current.attrs.fs, 0) && got.height === height && min === num(current.attrs.min, 0)) return;
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, fs, min, h: got.height });
        const $pos = editor.state.doc.resolve(pos);
        const y = num(current.attrs.y, 0);
        const area = num($pos.parent.attrs.height, 50);
        let next = Math.max(area, y + got.height + 2);
        // the drawing area that grew for this shape comes back with it
        if (got.height < height && Math.abs(area - (y + height + 2)) < 0.2) {
          next = y + got.height + 2;
          $pos.parent.forEach((other) => { if (other !== $pos.nodeAfter) next = Math.max(next, num(other.attrs.y, 0) + num(other.attrs.h, 0) + 2); });
        }
        if (round(next) !== area) tr.setNodeMarkup($pos.before(), undefined, { ...$pos.parent.attrs, height: round(next) });
        editor.view.dispatch(tr.setMeta('addToHistory', false));
      };
      const fitSoon = () => { if (!waiting) waiting = requestAnimationFrame(fit); };

      dom.addEventListener('pointerdown', (down: PointerEvent) => {
        if (!editor.isEditable || down.button !== 0) return;
        const grabbed = (down.target as HTMLElement).getAttribute?.('data-shape-handle');
        // a shape being typed in keeps normal text behaviour; a finger moves it with the ✥ button only
        if (!grabbed && (dom.hasAttribute('data-active') || down.pointerType !== 'mouse')) return;
        down.preventDefault();
        down.stopPropagation();
        const canvas = dom.closest('[data-diagram]') as HTMLElement | null;
        if (!canvas) return;
        const unit = canvas.getBoundingClientRect().width / 100;
        const start = { ...current.attrs } as Record<string, unknown>;
        const height = canvas.getBoundingClientRect().height / unit;
        let next = start;
        let moved = false;
        const onMove = (e: PointerEvent) => {
          if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return;
          moved = true;
          const dx = (e.clientX - down.clientX) / unit, dy = (e.clientY - down.clientY) / unit;
          next = grabbed === 'size'
            ? { ...start, min: 0, w: round(clamp(num(start.w, 20) + dx, 4, 100 - num(start.x, 0))), h: round(clamp(num(start.h, 12) + dy, 0.8, height - num(start.y, 0))) }
            : { ...start, x: round(clamp(num(start.x, 0) + dx, 0, 100 - num(start.w, 20))), y: round(clamp(num(start.y, 0) + dy, 0, Math.max(0, height - num(start.h, 12)))) };
          dom.setAttribute('style', shapeStyle(next));
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          const pos = getPos();
          if (pos === undefined) return;
          const tr = editor.state.tr;
          if (moved) tr.setNodeMarkup(pos, undefined, next);
          // put the cursor in the shape, so the toolbar acts on it
          cursorNear(tr, pos + current.nodeSize - 1);
          editor.view.dispatch(tr);
          editor.view.focus();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });

      return {
        dom,
        contentDOM: text,
        update: (updated: PMNode) => {
          if (updated.type !== current.type) return false;
          const changed = !updated.content.eq(current.content) || ['w', 'h', 'size', 'fs', 'kind'].some((k) => updated.attrs[k] !== current.attrs[k]);
          current = updated;
          paint();
          if (changed) fitSoon();
          return true;
        },
        ignoreMutation: (m) => m.target === dom || !text.contains(m.target),
        stopEvent: (e: Event) => !!(e.target as HTMLElement).getAttribute?.('data-shape-handle'),
        destroy: () => { editor.off('selectionUpdate', paint); if (waiting) cancelAnimationFrame(waiting); },
      };
    };
  },
});

// ── what the toolbar buttons do ─────────────────────────────────────────────

export interface ShapeAt { pos: number; node: PMNode; diagramPos: number; diagram: PMNode }

/** How deep the cursor's shape is (0 = not inside a shape). */
function shapeDepth($pos: ResolvedPos): number {
  for (let d = $pos.depth; d > 1; d -= 1) if ($pos.node(d).type.name === 'diagramShape') return d;
  return 0;
}

/** Puts the cursor in the writing nearest to `pos` (before it, unless told to look after). */
function cursorNear(tr: Transaction, pos: number, bias: 1 | -1 = -1) {
  return tr.setSelection(TextSelection.near(tr.doc.resolve(pos), bias));
}

/** The shape the cursor is in, if any. */
export function currentShape(editor: Editor): ShapeAt | null {
  const { $from } = editor.state.selection;
  const d = shapeDepth($from);
  if (!d) return null;
  return { pos: $from.before(d), node: $from.node(d), diagramPos: $from.before(d - 1), diagram: $from.node(d - 1) };
}

const content = (spec: ShapeSpec) => {
  const { text, ...attrs } = spec;
  return { type: 'diagramShape', attrs, content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] };
};

/** A new diagram at the cursor (or in place of `range`), with an empty line after it to carry on writing. */
export function insertDiagram(editor: Editor, height: number, shapes: ShapeSpec[], range?: { from: number; to: number }) {
  const node = editor.schema.nodeFromJSON({ type: 'diagram', attrs: { height }, content: shapes.map(content) });
  const { doc, selection } = editor.state;
  let from: number, to: number;
  if (range) ({ from, to } = range);
  else {
    const $at = doc.resolve(selection.to);
    const top = $at.depth ? $at.node(1) : null;
    // an empty line is used up; otherwise the diagram goes after what the cursor is in
    if (top && top.type.name === 'paragraph' && top.content.size === 0) { from = $at.before(1); to = $at.after(1); }
    else from = to = $at.depth ? $at.after(1) : selection.to;
  }
  const tr = editor.state.tr.replaceWith(from, to, [node, editor.schema.nodes.paragraph.create()]);
  // cursor at the end of the first shape
  cursorNear(tr, from + 1 + node.firstChild!.nodeSize - 1);
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

export function addShape(editor: Editor, kind: string, fill?: string) {
  const at = currentShape(editor);
  const step = at ? (at.diagram.childCount % 6) * 4 : 0;
  const spec = newShape(kind, 6 + step, 4 + step, fill ? { fill } : {});
  if (kind === 'text' || kind === 'textbox') spec.text = 'Type here';
  if (!at) { insertDiagram(editor, Math.max(30, spec.h + 12), [{ ...spec, x: round(50 - spec.w / 2), y: 6 }]); return; }
  const end = at.diagramPos + at.diagram.nodeSize - 1;
  const node = editor.schema.nodeFromJSON(content(spec));
  const tr = editor.state.tr;
  tr.setNodeMarkup(at.diagramPos, undefined, { height: Math.max(num(at.diagram.attrs.height, 50), spec.y + spec.h + 2) });
  tr.insert(end, node);
  cursorNear(tr, end + node.nodeSize - 1);
  editor.view.dispatch(tr);
  editor.view.focus();
}

export function setShape(editor: Editor, attrs: Record<string, unknown>) {
  const at = currentShape(editor);
  if (!at) return;
  const { from, to } = editor.state.selection;
  const tr = editor.state.tr.setNodeMarkup(at.pos, undefined, { ...at.node.attrs, ...attrs });
  tr.setSelection(TextSelection.create(tr.doc, from, to));
  editor.view.dispatch(tr);
}

/** Lying <-> standing (tape, line, arrows), around its own middle. */
export function swapShape(editor: Editor) {
  const at = currentShape(editor);
  if (!at) return;
  const { x, y, w, h } = at.node.attrs as Record<string, number>;
  setShape(editor, { w: h, h: w, x: round(clamp(x + w / 2 - h / 2, 0, 100)), y: round(Math.max(0, y + h / 2 - w / 2)) });
}

export function duplicateShape(editor: Editor) {
  const at = currentShape(editor);
  if (!at) return;
  const copy = at.node.type.create({ ...at.node.attrs, x: round(clamp(num(at.node.attrs.x, 0) + 4, 0, 96)), y: round(num(at.node.attrs.y, 0) + 4) }, at.node.content);
  const end = at.pos + at.node.nodeSize;
  const tr = editor.state.tr.insert(end, copy);
  cursorNear(tr, end + copy.nodeSize - 1);
  editor.view.dispatch(tr);
  editor.view.focus();
}

export function removeDiagram(editor: Editor) {
  const at = currentShape(editor);
  if (!at) return;
  editor.view.dispatch(editor.state.tr.delete(at.diagramPos, at.diagramPos + at.diagram.nodeSize));
  editor.view.focus();
}

export function removeShape(editor: Editor) {
  const at = currentShape(editor);
  if (!at) return;
  if (at.diagram.childCount === 1) { removeDiagram(editor); return; }
  const tr = editor.state.tr.delete(at.pos, at.pos + at.node.nodeSize);
  // stay in the same diagram: the shape before, or the one that moved up
  if (at.pos > at.diagramPos + 1) cursorNear(tr, at.pos - 1);
  else cursorNear(tr, at.pos + 1, 1);
  editor.view.dispatch(tr);
  editor.view.focus();
}

/** Shapes drawn later lie on top. */
export function orderShape(editor: Editor, where: 'front' | 'back') {
  const at = currentShape(editor);
  if (!at) return;
  const tr = editor.state.tr.delete(at.pos, at.pos + at.node.nodeSize);
  const target = where === 'back' ? at.diagramPos + 1 : tr.mapping.map(at.diagramPos + at.diagram.nodeSize - 1);
  tr.insert(target, at.node);
  cursorNear(tr, target + at.node.nodeSize - 1);
  editor.view.dispatch(tr);
  editor.view.focus();
}

/** Makes the drawing area taller or shorter (never shorter than what is in it). */
export function resizeDiagram(editor: Editor, by: number) {
  const at = currentShape(editor);
  if (!at) return;
  let lowest = 10;
  at.diagram.forEach((shape) => { lowest = Math.max(lowest, num(shape.attrs.y, 0) + num(shape.attrs.h, 0)); });
  const { from, to } = editor.state.selection;
  const tr = editor.state.tr.setNodeMarkup(at.diagramPos, undefined, { height: round(clamp(num(at.diagram.attrs.height, 50) + by, Math.min(lowest, 200), 200)) });
  tr.setSelection(TextSelection.create(tr.doc, from, to));
  editor.view.dispatch(tr);
}
