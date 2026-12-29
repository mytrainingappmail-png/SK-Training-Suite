// A diagram that lives on the page itself: shapes are dragged and resized like in PowerPoint and you type straight into
// them, so every button of the word toolbar (bold, colour, size, bullets, alignment…) works on that writing. Saved as plain HTML boxes
// placed in "container width" units, so readers see the same picture, scaled to their screen.

import { Node, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import type { ResolvedPos } from '@tiptap/pm/model';
import { inkFor, newShape, outlineArt, type ShapeSpec } from './diagramData';
import { cleanFrame } from './frames';
import { boxCount, boxesFor, buildLayout, diagramLayout } from './diagramLayouts';
import { SHAPE_TEXT_LONG, fitShape, hugDrawing, hugHeight, keepInside, isLongWriting, isWritingBox } from './shapeFit';
import { Plugin } from '@tiptap/pm/state';

const num = (v: unknown, fallback: number) => {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : fallback;
};
const round = (n: number) => Math.round(n * 10) / 10;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const HEX = /^#[0-9a-fA-F]{6}$/;

export function shapeStyle(a: Record<string, unknown>): string {
  const fill = a.fill === 'none' || HEX.test(String(a.fill)) ? String(a.fill) : '#1E3A8A';
  const edge = HEX.test(String(a.edge)) ? String(a.edge) : '';
  const art = edge ? outlineArt(String(a.kind), edge) : null;
  const outline = edge ? `;--ln:${edge}${art ? `;--art:${art}` : ''}` : '';
  const turn = num(a.turn, 0);
  // letters follow the drawing's width, so what fits while writing fits on every screen (no upper limit: a limit made
  // the letters smaller than the box was measured for, leaving empty space inside it)
  const fs = num(a.fs, 0);
  // (order: how the boxes follow one another where a phone stacks them - top to bottom, then left to right)
  const letters = fs > 0 ? `;font-size:max(5px,${fs}cqw);order:${Math.round(num(a.y, 0)) * 1000 + Math.round(num(a.x, 0))}` : '';
  return `left:${num(a.x, 0)}cqw;top:${num(a.y, 0)}cqw;width:${num(a.w, 20)}cqw;height:${num(a.h, 12)}cqw;--sh:${fill === 'none' ? 'transparent' : fill}${outline};color:${inkFor(String(a.kind), fill)}${letters}${turn ? `;transform:rotate(${turn}deg)` : ''}`;
}

const shapeDom = (a: Record<string, unknown>): Record<string, string> => ({
  'data-shape': String(a.kind), 'data-x': String(a.x), 'data-y': String(a.y), 'data-w': String(a.w), 'data-h': String(a.h),
  'data-fill': String(a.fill), 'data-turn': String(a.turn ?? 0), ...(Number(a.shadow) ? { 'data-shadow': '1' } : {}),
  ...(a.fill === 'none' ? { 'data-nofill': '1' } : {}), ...(HEX.test(String(a.edge)) ? { 'data-edge': String(a.edge), ...(outlineArt(String(a.kind), String(a.edge)) ? { 'data-art': '1' } : {}) } : {}),
  ...(Number(a.pin) ? { 'data-pin': '1' } : {}), ...(Number(a.depth) ? { 'data-depth': '1' } : {}),
  ...(a.part ? { 'data-part': String(a.part) } : {}),
  ...(a.box ? { 'data-box': String(a.box) } : {}), ...(a.va ? { 'data-va': String(a.va) } : {}),
  ...(cleanFrame('shape', a.frame) ? { 'data-frame': String(a.frame) } : {}),
  ...(num(a.fs, 0) > 0 ? { 'data-fs': String(a.fs) } : {}), ...(num(a.size, 0) > 0 ? { 'data-size': String(a.size) } : {}), ...(num(a.min, 0) > 0 ? { 'data-min': String(a.min) } : {}), style: shapeStyle(a),
});

// the looks that can be taken off again - removed before painting, or they would stay on the shape in the editor
const SWITCHED = ['shadow', 'nofill', 'edge', 'art', 'pin', 'depth', 'box', 'va', 'frame', 'part'];

const attr = (name: string, fallback: string | number) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return v === null ? fallback : typeof fallback === 'number' ? num(v, fallback) : v;
  },
  renderHTML: () => ({}),
});

/** Every drawing area exactly as tall as what is drawn in it (no band of empty space above or below). null = already so. */
function tidyDiagrams(tr: Transaction): Transaction | null {
  let changed = false;
  tr.doc.descendants((node, pos) => {
    if (node.type.name !== 'diagram') return true;
    const shapes: { at: number; node: PMNode }[] = [];
    node.forEach((shape, offset) => shapes.push({ at: pos + 1 + offset, node: shape }));
    if (!shapes.length) return false;
    const placed = shapes.map(({ node: n }) => ({ y: num(n.attrs.y, 0), w: num(n.attrs.w, 20), h: num(n.attrs.h, 12), turn: num(n.attrs.turn, 0), pin: !!Number(n.attrs.pin) }));
    const { lift, height } = hugDrawing(placed);
    const lifted = Math.abs(lift) >= 0.25;
    // only attributes change, so every position stays where it is
    shapes.forEach(({ at, node: n }, i) => {
      const x = keepInside(num(n.attrs.x, 0), placed[i]);
      const aside = Math.abs(x - num(n.attrs.x, 0)) >= 0.25;
      if (!lifted && !aside) return;
      tr.setNodeMarkup(at, undefined, { ...n.attrs, x: aside ? x : n.attrs.x, y: lifted ? round(num(n.attrs.y, 0) - lift) : n.attrs.y });
      changed = true;
    });
    if (Math.abs(height - num(node.attrs.height, 50)) >= 0.25) { tr.setNodeMarkup(pos, undefined, { ...node.attrs, height }); changed = true; }
    return false;
  });
  return changed ? tr : null;
}

/** Lines and points in a shape (a list counts each of its points). */
function blockCount(shape: PMNode): number {
  let n = 0;
  shape.descendants((node) => { if (node.isTextblock) n += 1; return true; });
  return n;
}

export const Diagram = Node.create({
  name: 'diagram',
  group: 'block',
  content: 'diagramShape+',
  isolating: true,
  defining: true,
  addAttributes() {
    return {
      height: { default: 50, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-diagram'), 50), renderHTML: () => ({}) },
      frame: { default: null, parseHTML: (el: HTMLElement) => cleanFrame('drawing', el.getAttribute('data-frame')), renderHTML: () => ({}) },
      // which ready diagram this is ('' = drawn by hand), so boxes can be added and lined up again
      layout: { default: '', parseHTML: (el: HTMLElement) => (diagramLayout(el.getAttribute('data-layout') ?? '') ? el.getAttribute('data-layout') : ''), renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-diagram]', priority: 100 }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: (transactions, _before, state) => (transactions.some((t) => t.docChanged) ? tidyDiagrams(state.tr) : null),
      // and once when a page is opened, so an old empty band goes too
      view: (view) => {
        const timer = setTimeout(() => { const tr = view.editable ? tidyDiagrams(view.state.tr) : null; if (tr) view.dispatch(tr.setMeta('addToHistory', false)); }, 400);
        return { destroy: () => clearTimeout(timer) };
      },
    })];
  },
  renderHTML({ node }) {
    const frame = cleanFrame('drawing', node.attrs.frame);
    const layout = String(node.attrs.layout || '');
    return ['div', { 'data-diagram': String(node.attrs.height), ...(frame ? { 'data-frame': frame } : {}), ...(layout ? { 'data-layout': layout } : {}), style: `aspect-ratio:100/${node.attrs.height}` }, 0];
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
      // edge = outline colour, pin / depth = a pin on it / a 3D look, va = 'top' keeps the writing at the top
      // box: '' = hugs a lot of writing, 'hug' = always hugs, 'own' = the height the writer pulled it to
      // part: 'item' = a box of a ready diagram, 'link' = its arrow or line, '' = added by hand
      part: attr('part', ''), edge: attr('edge', ''), pin: attr('pin', 0), depth: attr('depth', 0), box: attr('box', ''), va: attr('va', ''), frame: attr('frame', ''),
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
        SWITCHED.forEach((name) => dom.removeAttribute(`data-${name}`));
        Object.entries(shapeDom(current.attrs)).forEach(([k, v]) => dom.setAttribute(k, v));
        const pos = getPos();
        const { from, to } = editor.state.selection;
        dom.toggleAttribute('data-active', editor.isEditable && pos !== undefined && from > pos && to < pos + current.nodeSize);
      };
      paint();
      editor.on('selectionUpdate', paint);

      // after the writing (or the shape's size) changes: a written box takes exactly the height of its writing; other
      // shapes take smaller letters, then grow, so nothing spills out
      let waiting = 0;
      let written = false; // the writing changed (not the size pulled by hand)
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
        const kind = String(current.attrs.kind);
        const height = num(current.attrs.h, 12);
        const chosen = num(current.attrs.size, 0);
        const long = isLongWriting(current.textContent, blockCount(current));
        const hugs = isWritingBox(kind) && !!current.textContent.trim() && (current.attrs.box === 'hug' || (!current.attrs.box && long));
        let size: number;
        let tall: number;
        let min = 0;
        if (hugs) {
          size = chosen || (long ? SHAPE_TEXT_LONG : 2.6);
          tall = hugHeight(kind, need(size), !!Number(current.attrs.pin));
        } else {
          const own = num(current.attrs.min, 0) || height;
          const got = fitShape(kind, own, chosen || (long ? SHAPE_TEXT_LONG : 0), need);
          size = got.size;
          tall = got.height;
          min = got.height > own ? own : 0;
        }
        dom.style.fontSize = before;
        // a shape that was written in carries its letter size (an empty one keeps none)
        const fs = current.textContent ? size : num(current.attrs.fs, 0);
        if (fs === num(current.attrs.fs, 0) && Math.abs(tall - height) < 0.2 && min === num(current.attrs.min, 0)) return;
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, fs, min, h: tall });
        if (written && Math.abs(tall - height) >= 0.2 && current.attrs.part === 'item') reflow(tr, tr.doc.resolve(pos).before());
        written = false;
        editor.view.dispatch(tr.setMeta('addToHistory', false));
      };
      const fitSoon = () => { if (!waiting) waiting = requestAnimationFrame(fit); };
      // a box with a lot of writing saved earlier takes its right height as soon as the page is opened
      if (node.textContent.trim().length > 60) fitSoon();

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
        let next = start;
        let moved = false;
        const onMove = (e: PointerEvent) => {
          if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return;
          moved = true;
          const dx = (e.clientX - down.clientX) / unit, dy = (e.clientY - down.clientY) / unit;
          next = grabbed === 'size'
            // pulled clearly down = the writer wants it taller than its writing; pushed up = back to hugging
            ? { ...start, min: 0, box: dy > 2 ? 'own' : dy < -2 && start.box === 'own' ? '' : start.box, w: round(clamp(num(start.w, 20) + dx, 4, 100 - num(start.x, 0))), h: round(clamp(num(start.h, 12) + dy, 0.8, 300)) }
            : { ...start, x: round(clamp(num(start.x, 0) + dx, 0, 100 - num(start.w, 20))), y: round(clamp(num(start.y, 0) + dy, 0, 400)) };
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
          const changed = !updated.content.eq(current.content) || ['w', 'h', 'size', 'fs', 'kind', 'box', 'pin', 'edge'].some((k) => updated.attrs[k] !== current.attrs[k]);
          if (!updated.content.eq(current.content)) written = true;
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
export function insertDiagram(editor: Editor, height: number, shapes: ShapeSpec[], range?: { from: number; to: number }, layout = '') {
  const node = editor.schema.nodeFromJSON({ type: 'diagram', attrs: { height, layout }, content: shapes.map(content) });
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
  // cursor at the end of the first box (arrows and lines are drawn first, behind)
  let end = from + 1;
  for (let i = 0; i < node.childCount; i += 1) {
    end += node.child(i).nodeSize;
    if (node.child(i).attrs.part !== 'link') break;
  }
  cursorNear(tr, end - 1);
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** A ready diagram with the chosen number of boxes. */
export function insertLayout(editor: Editor, key: string, count: number) {
  const { height, shapes } = buildLayout(key, count);
  insertDiagram(editor, height, shapes, undefined, key);
}

const CONNECTORS = /^(arrow-|line$|tape$)/;

/** The shapes of a diagram: its boxes, its arrows and lines, and whatever was added by hand. */
function partsOf(diagram: PMNode, diagramPos: number) {
  const all: { at: number; node: PMNode }[] = [];
  diagram.forEach((node, offset) => all.push({ at: diagramPos + 1 + offset, node }));
  const made = all.some((s) => s.node.attrs.part);
  const items = all.filter((s) => (made ? s.node.attrs.part === 'item' : !CONNECTORS.test(String(s.node.attrs.kind))));
  const links = all.filter((s) => (made ? s.node.attrs.part === 'link' : CONNECTORS.test(String(s.node.attrs.kind))));
  return { items, links, extras: all.filter((s) => !items.includes(s) && !links.includes(s)) };
}

/** The height a box needs for what is written in it (0 = the layout's usual height will do). */
const needs = (node: PMNode) => (num(node.attrs.min, 0) > 0 || isLongWriting(node.textContent, blockCount(node)) ? num(node.attrs.h, 0) : 0);

/** Moves the boxes and arrows of a ready diagram back into line, keeping every box where it is in the page. */
function reflow(tr: Transaction, diagramPos: number) {
  const diagram = tr.doc.nodeAt(diagramPos);
  const layout = diagram ? diagramLayout(String(diagram.attrs.layout)) : null;
  if (!diagram || !layout) return;
  const { items, links } = partsOf(diagram, diagramPos);
  const made = buildLayout(layout.key, boxesFor(layout, items.length), items.map((s) => num(s.node.attrs.h, 0)));
  const wanted = { item: made.shapes.filter((s) => s.part === 'item'), link: made.shapes.filter((s) => s.part === 'link') };
  // something was added or taken away by hand: leave it to "Tidy up"
  if (wanted.item.length !== items.length || wanted.link.length !== links.length) return;
  // boxes only move (their size is what the writing or the writer made it); arrows and lines are drawn afresh
  items.forEach(({ at, node }, i) => tr.setNodeMarkup(at, undefined, { ...node.attrs, x: wanted.item[i].x, y: wanted.item[i].y }));
  links.forEach(({ at, node }, i) => {
    const { x, y, w, h, turn } = wanted.link[i];
    tr.setNodeMarkup(at, undefined, { ...node.attrs, x, y, w, h, turn });
  });
  tr.setNodeMarkup(diagramPos, undefined, { ...tr.doc.nodeAt(diagramPos)!.attrs, height: made.height });
}

/** How many boxes the diagram at the cursor has, and which ready diagram it is. */
export function diagramBoxes(diagram: PMNode, diagramPos: number): { layout: string; count: number; shapes: number } {
  const layout = diagramLayout(String(diagram.attrs.layout));
  const shapes = partsOf(diagram, diagramPos).items.length;
  return { layout: layout?.key ?? '', count: layout ? boxesFor(layout, shapes) : shapes, shapes };
}

/**
 * Draws the diagram at the cursor again: as another ready diagram, with more or fewer boxes, or just neatly lined up.
 * What is written in the boxes (and their colours) stays; boxes added by hand stay where they are.
 */
export function arrangeDiagram(editor: Editor, key: string, count: number) {
  const at = currentShape(editor);
  const layout = diagramLayout(key);
  if (!at || !layout) return;
  const { items, extras } = partsOf(at.diagram, at.diagramPos);
  const n = boxCount(layout, count);
  const same = at.diagram.attrs.layout === key;
  const made = buildLayout(key, n, items.map((s) => needs(s.node)));
  let box = 0;
  const shapes = made.shapes.map((spec) => {
    const old = spec.part === 'item' ? items[box++]?.node : undefined;
    if (!old) return editor.schema.nodeFromJSON(content(spec));
    const { x, y, w, h, turn } = spec;
    const attrs = { ...old.attrs, part: 'item', x, y, w, h, turn, min: 0, box: spec.box ?? '', ...(same ? {} : { kind: spec.kind }) };
    return old.type.create(attrs, old.content);
  });
  const height = Math.max(made.height, ...extras.map((s) => num(s.node.attrs.y, 0) + num(s.node.attrs.h, 0) + 1));
  const node = at.diagram.type.create({ ...at.diagram.attrs, layout: key, height }, [...shapes, ...extras.map((s) => s.node)]);
  const tr = editor.state.tr.replaceWith(at.diagramPos, at.diagramPos + at.diagram.nodeSize, node);
  // the cursor goes to the first box, so the diagram's tools stay open
  let first = at.diagramPos + 1;
  for (const s of shapes) { if (s.attrs.part === 'item') break; first += s.nodeSize; }
  cursorNear(tr, first + 2, 1);
  editor.view.dispatch(tr);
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
  tr.setNodeMarkup(at.diagramPos, undefined, { ...at.diagram.attrs, height: Math.max(num(at.diagram.attrs.height, 50), spec.y + spec.h + 2) });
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

/** A ready frame round the whole drawing the cursor is in (null = none). */
export function setDrawingFrame(editor: Editor, frame: string | null) {
  const at = currentShape(editor);
  if (!at) return;
  const { from, to } = editor.state.selection;
  const tr = editor.state.tr.setNodeMarkup(at.diagramPos, undefined, { ...at.diagram.attrs, frame });
  tr.setSelection(TextSelection.create(tr.doc, from, to));
  editor.view.dispatch(tr);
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
