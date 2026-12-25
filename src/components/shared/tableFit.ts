// Table columns and the pictures in them: "picture column big, text columns as wide as their words need", and one click that fits
// every picture of a table to its box - however it was put there (Insert image or the small "Aa" picture).

import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { isShapeSrc } from './shapeInline';

/** How much of the page the picture column(s) take. */
export const PICTURE_COLUMN_SIZES = [
  { label: 'Medium', share: 0.28 },
  { label: 'Large', share: 0.38 },
  { label: 'Extra large', share: 0.5 },
] as const;

const DEFAULT_PICTURE_SHARE = 0.38;

/** Width of every column in pixels. Picture columns share `share` of the page, the others split the rest by their words. */
export function columnPixels(textWeight: number[], isPicture: boolean[], available: number, share: number = DEFAULT_PICTURE_SHARE): number[] {
  const pictures = isPicture.filter(Boolean).length;
  const pictureTotal = pictures === 0 ? 0 : pictures === isPicture.length ? 1 : share;
  const textSum = textWeight.reduce((sum, w, i) => (isPicture[i] ? sum : sum + w), 0) || 1;
  return textWeight.map((w, i) => Math.max(40, Math.round(available * (isPicture[i] ? pictureTotal / pictures : ((1 - pictureTotal) * w) / textSum))));
}

const isPhoto = (n: PMNode) => (n.type.name === 'image' || (n.type.name === 'inlinePicture' && !n.attrs.over)) && !isShapeSrc(n.attrs.src);

export function hasPhoto(node: PMNode): boolean {
  let found = false;
  node.descendants((n) => { if (isPhoto(n)) found = true; return !found; });
  return found;
}

/** For every column: how much room its words ask for, and whether it is a column of pictures. */
export function tableColumns(table: PMNode): { weight: number[]; isPicture: boolean[] } {
  let count = 0;
  table.forEach((row) => { let n = 0; row.forEach((c) => { n += (c.attrs.colspan as number) || 1; }); count = Math.max(count, n); });
  const weight = new Array<number>(count).fill(6);
  const isPicture = new Array<boolean>(count).fill(false);
  table.forEach((row) => {
    let col = 0;
    row.forEach((cell) => {
      const span = (cell.attrs.colspan as number) || 1;
      if (span === 1) {
        const text = cell.textContent.trim();
        const longestWord = Math.max(0, ...text.split(/\s+/).map((w) => w.length));
        weight[col] = Math.max(weight[col], Math.min(46, Math.max(longestWord + 2, Math.min(34, text.length * 0.7))));
        if (text.length < 30 && hasPhoto(cell)) isPicture[col] = true;
      }
      col += span;
    });
  });
  return { weight, isPicture };
}

/** Writes the column widths on every box of the table (the table is the node at `pos` in the transaction's page). */
export function setColumnWidths(tr: import('@tiptap/pm/state').Transaction, pos: number, px: number[]): void {
  const table = tr.doc.nodeAt(pos);
  if (!table) return;
  table.forEach((row, rowOffset) => {
    let col = 0;
    row.forEach((cell, cellOffset) => {
      const span = (cell.attrs.colspan as number) || 1;
      tr.setNodeMarkup(pos + 1 + rowOffset + 1 + cellOffset, undefined, { ...cell.attrs, colwidth: px.slice(col, col + span) });
      col += span;
    });
  });
}

/** What a box should hold so its pictures fill it: fixed-size pictures become fitted ones, the empty lines around them go. */
function fittedBlocks(editor: Editor, cell: PMNode): PMNode[] {
  const inline = editor.schema.nodes.inlinePicture;
  const paragraph = editor.schema.nodes.paragraph;
  const blocks: PMNode[] = [];
  cell.forEach((block) => {
    if (block.type.name === 'paragraph' && block.content.size === 0) return;
    if (block.type.name === 'image' && isPhoto(block)) {
      // a picture that was drawn on or given a frame keeps what it is, it only loses its fixed size
      if (block.attrs.annot || block.attrs.fx) {
        blocks.push(block.type.create({ ...block.attrs, width: null, height: null, x: null, gap: null }));
        return;
      }
      blocks.push(paragraph.create(null, inline.create({ src: block.attrs.src, alt: block.attrs.alt, opacity: block.attrs.opacity, fit: 'width' })));
      return;
    }
    if (block.isTextblock) {
      const parts: PMNode[] = [];
      block.forEach((child) => parts.push(child.type === inline && isPhoto(child) ? inline.create({ ...child.attrs, fit: 'width', w: null }) : child));
      blocks.push(block.type.create(block.attrs, parts, block.marks));
      return;
    }
    blocks.push(block);
  });
  return blocks;
}

/** One click: every picture of the table fits its box, the picture column gets the chosen width, the words take the rest. */
export function fitTablePictures(editor: Editor, pos: number, share: number): boolean {
  const table = editor.state.doc.nodeAt(pos);
  if (!table || table.type.name !== 'table') return false;
  const cells: { at: number; node: PMNode }[] = [];
  table.forEach((row, rowOffset) => row.forEach((cell, cellOffset) => {
    if (hasPhoto(cell)) cells.push({ at: pos + 1 + rowOffset + 1 + cellOffset, node: cell });
  }));
  if (cells.length === 0) return false;

  const tr = editor.state.tr;
  // from the last box to the first, so the places of the earlier ones do not move
  cells.reverse().forEach(({ at, node }) => tr.replaceWith(at + 1, at + node.nodeSize - 1, fittedBlocks(editor, node)));

  const now = tr.doc.nodeAt(pos)!;
  const { weight, isPicture } = tableColumns(now);
  const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
  const available = Math.max(300, Math.round(dom?.getBoundingClientRect().width || 640));
  setColumnWidths(tr, pos, columnPixels(weight, isPicture, available, share));
  editor.view.dispatch(tr);
  return true;
}
