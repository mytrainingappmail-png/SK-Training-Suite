// Moving a picture / shape with the mouse (or a finger), Word style: grab the picture itself (mouse) or its "Move" grip and drag it
// DOWN, UP, LEFT or RIGHT - it lands exactly where the dashed outline shows. The text stays a normal flowing page (so it still fits a
// phone): the place is saved as "between which two paragraphs", "how much empty space above" (gap, pixels) and "how far from the left"
// (x, percent of the page width). The arrow keys nudge a selected picture the same way.

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { inLineEm, isShapeSrc, shapeIntoText, textSpotAt } from './shapeInline';
import { cellNear, cellPosOf, formatOver, overFromRect, parseOver, putOver } from './overTable';
import { stretchableShape } from './stretchableShape';

export { stretchableShape };

const MAX_GAP = 1200;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The writing area of the editor (inside its padding). */
function column(view: EditorView) {
  const r = view.dom.getBoundingClientRect();
  const cs = getComputedStyle(view.dom);
  const left = r.left + (parseFloat(cs.paddingLeft) || 0);
  return { left, width: Math.max(1, r.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)), top: r.top + (parseFloat(cs.paddingTop) || 0) };
}

/** Left offset in pixels -> how it is saved: snapped to left / centre / right when close, otherwise a percentage. */
export function horizontalPlace(leftPx: number, width: number, columnWidth: number): { align: string | null; x: number | null } {
  const room = Math.max(0, columnWidth - width);
  const left = clamp(leftPx, 0, room);
  if (left < 6) return { align: null, x: null };
  if (room - left < 6) return { align: 'right', x: null };
  if (Math.abs(left - room / 2) < 8) return { align: 'center', x: null };
  return { align: null, x: Math.round((left / columnWidth) * 1000) / 10 };
}

/** Where would the picture go if its top edge were dropped at this height: between which top-level blocks, and how much space above it. */
function verticalPlace(view: EditorView, from: number, movingHeight: number, top: number): { pos: number; gap: number } {
  let offset = 0;
  let prevBottom = column(view).top;
  // blank lines at the very end do not count - otherwise every move to the bottom would pile up another one
  let count = view.state.doc.childCount;
  let tail = view.state.doc.content.size;
  while (count > 0) {
    const last = view.state.doc.child(count - 1);
    if (!isBlankLine(last) && tail - last.nodeSize !== from) break;
    count -= 1;
    tail -= last.nodeSize;
  }
  for (let i = 0; i < count; i += 1) {
    const node = view.state.doc.child(i);
    if (offset !== from) {
      const el = view.nodeDOM(offset) as HTMLElement | null;
      const r = el?.getBoundingClientRect?.();
      if (r) {
        const shift = offset > from ? movingHeight : 0;   // the blocks after it will move up once it is lifted out
        const blockTop = r.top - shift;
        if (top < blockTop + r.height / 2) return { pos: offset, gap: gapFrom(top, prevBottom) };
        prevBottom = r.bottom - shift;
      }
    }
    offset += node.nodeSize;
  }
  return { pos: offset, gap: gapFrom(top, prevBottom) };
}

const isBlankLine = (n: { type: { name: string }; content: { size: number } }) => n.type.name === 'paragraph' && n.content.size === 0;

/** Keeps at most one blank line at the very end. */
function trimBlankTail(tr: import('@tiptap/pm/state').Transaction) {
  while (tr.doc.childCount > 1) {
    const last = tr.doc.child(tr.doc.childCount - 1);
    const before = tr.doc.child(tr.doc.childCount - 2);
    if (!isBlankLine(last) || !isBlankLine(before)) break;
    tr.delete(tr.doc.content.size - last.nodeSize, tr.doc.content.size);
  }
}

function gapFrom(top: number, prevBottom: number): number {
  const gap = Math.round(top - prevBottom - 8);
  return gap < 6 ? 0 : Math.min(MAX_GAP, gap);
}

export function attachMoveGrip(host: HTMLElement, picture: HTMLImageElement, editor: Editor, getPos: () => number | undefined) {
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.setAttribute('data-move-grip', '');
  grip.setAttribute('contenteditable', 'false');
  grip.title = 'Hold and drag to move it anywhere';
  grip.textContent = '✥ Move';
  host.appendChild(grip);

  const begin = (down: PointerEvent) => {
    if (!editor.isEditable || down.button !== 0) return;
    down.preventDefault();
    down.stopPropagation();
    const start = getPos();
    if (start === undefined) return;
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, start)));
    editor.view.focus();

    const rect = picture.getBoundingClientRect();
    const container = (host.closest('[data-resize-container]') as HTMLElement | null) ?? host;
    const cs = getComputedStyle(container);
    const movingHeight = container.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
    const grabX = down.clientX - rect.left;
    const grabY = down.clientY - rect.top;

    const ghost = document.createElement('div');
    ghost.style.cssText = 'position:fixed;border:2px dashed #4F46E5;background:rgba(79,70,229,0.08);border-radius:6px;pointer-events:none;z-index:9999;display:none';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    document.body.appendChild(ghost);
    const scroller = editor.view.dom.closest('.overflow-y-auto') as HTMLElement | null;
    let moved = false;
    // a shape let go on a line of words goes INTO that line (a bar shows the exact spot)
    const dragged = editor.state.doc.nodeAt(start);
    const canGoInText = !!dragged && isShapeSrc(dragged.attrs.src) && !dragged.attrs.annot;
    const caret = document.createElement('div');
    caret.setAttribute('data-drop-caret', '');
    caret.style.cssText = 'position:fixed;width:3px;border-radius:2px;background:#4F46E5;pointer-events:none;z-index:10000;display:none';
    document.body.appendChild(caret);

    const target = (e: PointerEvent) => {
      const col = column(editor.view);
      const left = clamp(e.clientX - grabX - col.left, 0, Math.max(0, col.width - rect.width));
      return { col, left, top: e.clientY - grabY };
    };
    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return;
      moved = true;
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (e.clientY < r.top + 30) scroller.scrollTop -= 12;
        else if (e.clientY > r.bottom - 30) scroller.scrollTop += 12;
      }
      const t = target(e);
      ghost.style.display = 'block';
      ghost.style.left = `${t.col.left + t.left}px`;
      ghost.style.top = `${t.top}px`;
      const spot = canGoInText ? textSpotAt(editor.view, e.clientX, e.clientY) : null;
      caret.style.display = spot ? 'block' : 'none';
      ghost.style.opacity = spot ? '0.35' : '1';
      if (spot) {
        caret.style.left = `${spot.left - 1}px`;
        caret.style.top = `${spot.top}px`;
        caret.style.height = `${spot.height}px`;
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      ghost.remove();
      caret.remove();
    };
    const onUp = (e: PointerEvent) => {
      stop();
      if (!moved) return;
      const from = getPos();
      if (from === undefined) return;
      const node = editor.state.doc.nodeAt(from);
      if (!node) return;
      // a shape let go on a table stays exactly there, lying over it
      if (canGoInText) {
        const shown = { left: e.clientX - grabX, top: e.clientY - grabY, width: rect.width, height: rect.height };
        const cell = cellNear(editor.view, shown.left + shown.width / 2, shown.top + shown.height / 2);
        const cellPos = cell ? cellPosOf(editor.view, cell) : null;
        if (cell && cellPos !== null) {
          const fontPx = parseFloat(getComputedStyle(cell).fontSize);
          const attrs = { src: stretchableShape(String(node.attrs.src)), alt: node.attrs.alt, opacity: node.attrs.opacity, em: inLineEm(rect.height, fontPx), over: formatOver(overFromRect(shown, cell.getBoundingClientRect())) };
          if (putOver(editor, cellPos, attrs, { from, to: from + node.nodeSize })) return;
        }
      }
      const spot = canGoInText ? textSpotAt(editor.view, e.clientX, e.clientY) : null;
      if (spot) {
        const fontPx = parseFloat(getComputedStyle(editor.view.dom).fontSize);
        if (shapeIntoText(editor, from, spot.pos, { width: rect.width, height: rect.height, fontPx })) return;
      }
      const t = target(e);
      const v = verticalPlace(editor.view, from, movingHeight, t.top);
      const h = horizontalPlace(t.left, rect.width, t.col.width);
      // a picture with text beside it keeps its side (left / right); it is only moved to another spot between paragraphs
      const wrapped = !!node.attrs.wrap;
      const attrs = { ...node.attrs, ...(wrapped ? { align: null, x: null } : h), gap: wrapped ? null : v.gap || null, width: node.attrs.width ?? Math.round(rect.width), height: node.attrs.height ?? Math.round(rect.height) };
      const tr = editor.state.tr;
      if (v.pos === from || v.pos === from + node.nodeSize) {
        tr.setNodeMarkup(from, undefined, attrs);
        tr.setSelection(NodeSelection.create(tr.doc, from));
      } else {
        tr.delete(from, from + node.nodeSize);
        const to = tr.mapping.map(v.pos);
        tr.insert(to, node.type.create(attrs, node.content, node.marks));
        trimBlankTail(tr);
        tr.setSelection(NodeSelection.create(tr.doc, to));
      }
      editor.view.dispatch(tr);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
  };

  grip.addEventListener('pointerdown', begin);
  // with a mouse the picture itself can be dragged too, like in Word (on a phone the finger keeps scrolling; use the grip there)
  picture.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') begin(e); });
}

/** Arrow keys on a selected picture / shape nudge it: left / right along the page, up / down more or less space above (Shift = bigger steps). */
export function nudgePicture(view: EditorView, event: KeyboardEvent): boolean {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return false;
  const sel = view.state.selection;
  // a shape lying over a table moves a little with each press
  if (sel instanceof NodeSelection && sel.node.type.name === 'inlinePicture') {
    const over = parseOver(sel.node.attrs.over);
    if (!over) return false;
    const by = event.shiftKey ? 5 : 1;
    const next = { ...over, x: over.x + (event.key === 'ArrowRight' ? by : event.key === 'ArrowLeft' ? -by : 0), y: over.y + (event.key === 'ArrowDown' ? by : event.key === 'ArrowUp' ? -by : 0) };
    const moved = view.state.tr.setNodeMarkup(sel.from, undefined, { ...sel.node.attrs, over: formatOver(next) });
    moved.setSelection(NodeSelection.create(moved.doc, sel.from));
    view.dispatch(moved);
    event.preventDefault();
    return true;
  }
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image' || sel.node.attrs.wrap) return false;
  const dom = view.nodeDOM(sel.from) as HTMLElement | null;
  const img = dom instanceof HTMLImageElement ? dom : dom?.querySelector('img');
  if (!img) return false;
  const step = event.shiftKey ? 30 : 5;
  const col = column(view);
  const rect = img.getBoundingClientRect();
  const attrs: Record<string, unknown> = { ...sel.node.attrs, width: sel.node.attrs.width ?? Math.round(rect.width), height: sel.node.attrs.height ?? Math.round(rect.height) };
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const left = rect.left - col.left + (event.key === 'ArrowRight' ? step : -step);
    const room = Math.max(0, col.width - rect.width);
    const v = clamp(left, 0, room);
    attrs.align = v >= room && room > 0 ? 'right' : null;
    attrs.x = v <= 0 || attrs.align ? null : Math.round((v / col.width) * 1000) / 10;
  } else {
    const gap = clamp((Number(sel.node.attrs.gap) || 0) + (event.key === 'ArrowDown' ? step : -step), 0, MAX_GAP);
    attrs.gap = gap || null;
  }
  const tr = view.state.tr.setNodeMarkup(sel.from, undefined, attrs);
  tr.setSelection(NodeSelection.create(tr.doc, sel.from));
  view.dispatch(tr);
  event.preventDefault();
  return true;
}
