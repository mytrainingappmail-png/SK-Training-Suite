// A drawn shape can live in two places: on its own line (big, free to drag anywhere on the page) or INSIDE a line of text, like a
// letter - "Understand → Learn about the client...". This file moves a shape between the two and finds the spot in the text where a
// dragged shape was let go.

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { DEFAULT_INLINE_EM, cleanInlineEm } from './inlinePicture';

const PREFIX = 'data:image/svg+xml,';
/** Taller than this (in text heights) would push the lines apart, so it is brought down to the normal in-line size. */
const MAX_IN_LINE_EM = 2.6;

export const isShapeSrc = (src: unknown): src is string => typeof src === 'string' && src.startsWith(PREFIX);

/** In a line of text the shape keeps the proportions written inside it - so write the current (stretched) size into it. */
export function shapeWithSize(src: string, width: number, height: number): string {
  if (!isShapeSrc(src) || !(width > 0) || !(height > 0)) return src;
  const svg = decodeURIComponent(src.slice(PREFIX.length)).replace(/<svg [^>]*>/, (tag) =>
    tag.replace(/ width="[^"]*"/, ` width="${Math.round(width)}"`).replace(/ height="[^"]*"/, ` height="${Math.round(height)}"`));
  return PREFIX + encodeURIComponent(svg);
}

export function inLineEm(heightPx: number, fontPx: number): number {
  const em = heightPx / (fontPx || 14);
  return !Number.isFinite(em) || em <= 0 || em > MAX_IN_LINE_EM ? DEFAULT_INLINE_EM : cleanInlineEm(em);
}

export interface TextSpot { pos: number; left: number; top: number; height: number }

/** Is the pointer on a line that has words in it? Then this is the exact spot in that line. */
export function textSpotAt(view: EditorView, x: number, y: number): TextSpot | null {
  const box = view.dom.getBoundingClientRect();
  if (x < box.left || x > box.right) return null;
  const hit = view.posAtCoords({ left: x, top: y });
  if (!hit) return null;
  const $pos = view.state.doc.resolve(hit.pos);
  if (!$pos.parent.isTextblock || $pos.parent.content.size === 0 || $pos.parent.type.spec.code) return null;
  const at = view.coordsAtPos(hit.pos);
  if (y < at.top - 3 || y > at.bottom + 3) return null;
  return { pos: hit.pos, left: at.left, top: at.top, height: at.bottom - at.top };
}

interface PictureSize { width: number; height: number; fontPx: number }

/** Takes the shape on its own line (at `from`) and puts it inside the text at `to` (both positions in the current page). */
export function shapeIntoText(editor: Editor, from: number, to: number, size: PictureSize): boolean {
  const node = editor.state.doc.nodeAt(from);
  const type = editor.schema.nodes.inlinePicture;
  if (!node || !type || !isShapeSrc(node.attrs.src)) return false;
  const inline = type.create({
    src: shapeWithSize(node.attrs.src, size.width, size.height),
    alt: node.attrs.alt,
    em: inLineEm(size.height, size.fontPx),
    opacity: node.attrs.opacity,
  });
  const tr = editor.state.tr.delete(from, from + node.nodeSize);
  const at = tr.mapping.map(to);
  if (!tr.doc.resolve(at).parent.isTextblock) return false;
  tr.insert(at, inline);
  tr.setSelection(NodeSelection.create(tr.doc, at));
  editor.view.dispatch(tr);
  return true;
}

/** The "Inside the line above" button: the shape goes to the end of the words just before it. */
export function textEndBefore(editor: Editor, from: number): number | null {
  let found: number | null = null;
  editor.state.doc.nodesBetween(0, from, (node, pos) => {
    if (node.isTextblock && node.content.size > 0 && pos + node.nodeSize <= from) found = pos + node.nodeSize - 1;
    return true;
  });
  return found;
}

/** Back to a shape on its own line (just below the line it was in), where it can be made big and dragged about. */
export function shapeOutOfText(editor: Editor, pos: number): boolean {
  const node = editor.state.doc.nodeAt(pos);
  const type = editor.schema.nodes.image;
  if (!node || !type) return false;
  // a shape that was stretched in the line keeps that size on its own line
  const shown = node.attrs.w ? (editor.view.nodeDOM(pos) as HTMLElement | null)?.querySelector('img') : null;
  const size = shown?.offsetWidth ? { width: shown.offsetWidth, height: shown.offsetHeight } : {};
  const block = type.create({ src: node.attrs.src, alt: node.attrs.alt, opacity: node.attrs.opacity, ...size });
  const after = editor.state.doc.resolve(pos).after();
  const tr = editor.state.tr.insert(after, block).delete(pos, pos + 1);
  tr.setSelection(NodeSelection.create(tr.doc, after - 1));
  editor.view.dispatch(tr);
  return true;
}

/** True when the picture is the last thing in its line and a line of text follows - that line can then be brought up beside it. */
export function canJoinNextLine(editor: Editor, pos: number): boolean {
  const $pos = editor.state.doc.resolve(pos);
  if (!$pos.parent.isTextblock || pos + 1 !== $pos.end()) return false;
  const next = editor.state.doc.nodeAt($pos.after());
  return !!next && next.type.name === 'paragraph' && next.content.size > 0;
}

export function joinNextLine(editor: Editor, pos: number): boolean {
  if (!canJoinNextLine(editor, pos)) return false;
  const tr = editor.state.tr.join(editor.state.doc.resolve(pos).after());
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  editor.view.dispatch(tr);
  return true;
}
