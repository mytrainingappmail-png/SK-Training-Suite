// A picture standing beside a block of writing: two columns, the picture exactly as tall as the words next to it.
// The writing keeps its own letters and can be typed in as usual; the picture can be made wider and taller.
// Saved as plain HTML, so readers see the same thing (on a phone the picture goes above the words).

import { Node, type Editor } from '@tiptap/core';
import { Fragment, type Node as PMNode, type ResolvedPos } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

export type PictureSide = 'left' | 'right';
export type PictureFit = 'whole' | 'stretch';
export type PicturePlace = 'top' | 'middle' | 'bottom';

export const PICTURE_MIN = 15;
export const PICTURE_MAX = 70;
export const PICTURE_USUAL = 38;
export const PICTURE_TALLEST = 900;

/** The share of the width the picture takes, in percent. */
export function cleanPictureSize(v: unknown): number {
  const n = Math.round(parseFloat(String(v)));
  return Number.isFinite(n) ? Math.min(PICTURE_MAX, Math.max(PICTURE_MIN, n)) : PICTURE_USUAL;
}

/** The height the writer gave the block, in pixels (0 = as tall as the words). */
export function cleanPictureTall(v: unknown): number {
  const n = Math.round(parseFloat(String(v)));
  return Number.isFinite(n) && n > 0 ? Math.min(PICTURE_TALLEST, n) : 0;
}

const oneOf = <T extends string>(v: unknown, list: readonly T[]): T => (list.includes(v as T) ? (v as T) : list[0]);
const cleanSide = (v: unknown) => oneOf<PictureSide>(v, ['right', 'left']);
const cleanFit = (v: unknown) => oneOf<PictureFit>(v, ['whole', 'stretch']);
const cleanPlace = (v: unknown) => oneOf<PicturePlace>(v, ['middle', 'top', 'bottom']);

const look = (a: Record<string, unknown>): Record<string, string> => ({
  'data-sidepic': cleanSide(a.side),
  'data-size': String(cleanPictureSize(a.size)),
  'data-fit': cleanFit(a.fit),
  'data-va': cleanPlace(a.va),
  'data-tall': String(cleanPictureTall(a.tall)),
  style: `--pw:${cleanPictureSize(a.size)}%${cleanPictureTall(a.tall) ? `;min-height:${cleanPictureTall(a.tall)}px` : ''}`,
});

const kept = (name: string, fallback: string | number) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => el.getAttribute(name) ?? fallback,
  renderHTML: () => ({}),
});

export const SidePicture = Node.create({
  name: 'sidePicture',
  group: 'block',
  content: 'block+',
  isolating: true,
  defining: true,
  addAttributes() {
    return {
      src: { default: '', parseHTML: (el: HTMLElement) => el.querySelector(':scope > [data-sidepic-pic] > img')?.getAttribute('src') ?? '', renderHTML: () => ({}) },
      side: kept('data-sidepic', 'right'),
      size: kept('data-size', PICTURE_USUAL),
      fit: kept('data-fit', 'whole'),
      va: kept('data-va', 'middle'),
      tall: kept('data-tall', 0),
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-sidepic]', priority: 100, contentElement: '[data-sidepic-text]' }];
  },
  renderHTML({ node }) {
    return ['div', look(node.attrs),
      ['div', { 'data-sidepic-pic': '' }, ['img', { src: String(node.attrs.src), alt: '' }]],
      ['div', { 'data-sidepic-text': '' }, 0]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      const pic = document.createElement('div');
      pic.setAttribute('data-sidepic-pic', '');
      pic.setAttribute('contenteditable', 'false');
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      const grip = document.createElement('span');
      grip.setAttribute('data-sidepic-grip', '');
      grip.title = 'Hold and drag: sideways for width, up and down for height';
      grip.textContent = '⤡';
      pic.append(img, grip);
      const text = document.createElement('div');
      text.setAttribute('data-sidepic-text', '');
      dom.append(pic, text);

      const paint = () => {
        Object.entries(look(current.attrs)).forEach(([k, v]) => dom.setAttribute(k, v));
        if (img.getAttribute('src') !== String(current.attrs.src)) img.setAttribute('src', String(current.attrs.src));
      };
      paint();

      pic.addEventListener('pointerdown', (down: PointerEvent) => {
        if (!editor.isEditable || down.button !== 0) return;
        down.preventDefault();
        const pos = getPos();
        if (pos === undefined) return;
        if (down.target !== grip) {
          editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
          editor.view.focus();
          return;
        }
        const box = dom.getBoundingClientRect();
        const width = box.width || 1;
        const words = text.getBoundingClientRect().height;
        const start = cleanPictureSize(current.attrs.size);
        const startTall = cleanPictureTall(current.attrs.tall);
        const towards = cleanSide(current.attrs.side) === 'left' ? 1 : -1;
        let size = start;
        let tall = startTall;
        const onMove = (e: PointerEvent) => {
          size = cleanPictureSize(start + (towards * (e.clientX - down.clientX) * 100) / width);
          const dy = e.clientY - down.clientY;
          // pushed back to the height of the words = follow the words again
          if (Math.abs(dy) > 6) tall = box.height + dy <= words + 4 ? 0 : cleanPictureTall(box.height + dy);
          dom.style.setProperty('--pw', `${size}%`);
          dom.style.minHeight = tall ? `${tall}px` : '';
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          const at = getPos();
          if (at === undefined || (size === start && tall === startTall)) return;
          const tr = editor.state.tr.setNodeMarkup(at, undefined, { ...current.attrs, size, tall });
          editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)));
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
          current = updated;
          paint();
          return true;
        },
        ignoreMutation: (m) => m.target === dom || !text.contains(m.target),
        stopEvent: (e: Event) => pic.contains(e.target as globalThis.Node),
        selectNode: () => dom.setAttribute('data-active', ''),
        deselectNode: () => dom.removeAttribute('data-active'),
      };
    };
  },
});

// ── what the toolbar buttons do ─────────────────────────────────────────────

/** The picture block the cursor is in (or has selected), if any. */
export function currentSidePicture(editor: Editor): { pos: number; node: PMNode; selected: boolean } | null {
  const { selection } = editor.state;
  if (selection instanceof NodeSelection && selection.node.type.name === 'sidePicture') return { pos: selection.from, node: selection.node, selected: true };
  const { $from } = selection;
  for (let d = $from.depth; d > 0; d -= 1) if ($from.node(d).type.name === 'sidePicture') return { pos: $from.before(d), node: $from.node(d), selected: false };
  return null;
}

const LISTS = ['bulletList', 'orderedList', 'taskList'];

/** A title line: a heading, or a short line written wholly in bold or ending in a colon. */
function isTitle(node: PMNode): boolean {
  if (node.type.name === 'heading') return true;
  if (node.type.name !== 'paragraph' || !node.content.size || node.textContent.length > 80) return false;
  let bold = true;
  node.forEach((child) => { if (child.isText && child.text?.trim() && !child.marks.some((m) => m.type.name === 'bold')) bold = false; });
  return bold || node.textContent.trim().endsWith(':');
}

/** How deep the box the writing sits in is (a table cell or a text box; 0 = the page itself). */
function boxDepth($pos: ResolvedPos): number {
  for (let d = $pos.depth; d > 0; d -= 1) if (['tableCell', 'tableHeader', 'callout', 'blockquote'].includes($pos.node(d).type.name)) return d;
  return 0;
}

/**
 * Which lines go beside the picture: the selected ones, or else the title with its points around the cursor.
 * Gives the first and last line's number inside their box.
 */
export function linesBeside(box: PMNode, first: number, last: number, selected: boolean): [number, number] {
  if (selected || first !== last) return [first, last];
  // the cursor is on the empty line under some writing: that writing is what is meant
  const empty = box.child(first).type.name === 'paragraph' && !box.child(first).content.size;
  if (empty && first > 0 && (LISTS.includes(box.child(first - 1).type.name) || box.child(first - 1).textContent.trim())) return linesBeside(box, first - 1, first - 1, false);
  const at = box.child(first);
  if (LISTS.includes(at.type.name)) return [first > 0 && isTitle(box.child(first - 1)) ? first - 1 : first, last];
  if (!isTitle(at)) return [first, last];
  let end = last;
  while (end + 1 < box.childCount) {
    const next = box.child(end + 1);
    if (isTitle(next) || !(LISTS.includes(next.type.name) || (next.type.name === 'paragraph' && next.content.size))) break;
    end += 1;
  }
  return [first, end];
}

/** Puts a picture beside the lines at the cursor. A picture block already there just gets the new picture. */
export function addSidePicture(editor: Editor, src: string) {
  const here = currentSidePicture(editor);
  if (here) { setSidePicture(editor, { src }); return; }
  const { state } = editor;
  let { $from, $to } = state.selection;
  // inside a diagram or a list, the picture goes beside the whole of it
  let depth = boxDepth($from);
  if ($from.depth === depth) { $from = state.doc.resolve(Math.min(state.doc.content.size, $from.pos + 1)); $to = $from; depth = boxDepth($from); }
  const box = $from.node(depth);
  const first = $from.index(depth);
  const sameBox = $to.depth >= depth && $to.node(depth) === box;
  const [a, b] = linesBeside(box, first, sameBox ? $to.index(depth) : first, !state.selection.empty);
  const from = $from.posAtIndex(a, depth);
  const to = $from.posAtIndex(b + 1, depth);
  const node = state.schema.nodes.sidePicture.create({ src }, state.doc.slice(from, to).content);
  const tr = state.tr.replaceWith(from, to, Fragment.from(node));
  const after = from + node.nodeSize;
  // always somewhere to carry on writing below
  if (after >= tr.doc.content.size) tr.insert(after, state.schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1), 1));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

export function setSidePicture(editor: Editor, attrs: Record<string, unknown>) {
  const at = currentSidePicture(editor);
  if (!at) return;
  const tr = editor.state.tr.setNodeMarkup(at.pos, undefined, { ...at.node.attrs, ...attrs });
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at.pos)));
}

/** Taller or shorter by a step; never shorter than the words beside it. */
export function stepPictureHeight(editor: Editor, by: number) {
  const at = currentSidePicture(editor);
  const dom = at ? (editor.view.nodeDOM(at.pos) as HTMLElement | null) : null;
  if (!at || !dom) return;
  const words = dom.querySelector(':scope > [data-sidepic-text]')?.getBoundingClientRect().height ?? 0;
  const next = (cleanPictureTall(at.node.attrs.tall) || dom.getBoundingClientRect().height) + by;
  setSidePicture(editor, { tall: next <= words + 4 ? 0 : cleanPictureTall(next) });
}

/** Takes the picture away; the writing stays. */
export function removeSidePicture(editor: Editor) {
  const at = currentSidePicture(editor);
  if (!at) return;
  const tr = editor.state.tr.replaceWith(at.pos, at.pos + at.node.nodeSize, at.node.content);
  editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at.pos), 1)));
  editor.view.focus();
}
