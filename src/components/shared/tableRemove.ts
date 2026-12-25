// "No table": the table goes, what was written and placed in its boxes stays, one box after the other (left to right, row by row).

import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import { cleanInlineEm } from './inlinePicture';

/** Everything inside the boxes of a table, in reading order. Empty lines are left out. */
export function tableContent(table: PMNode): PMNode[] {
  const blocks: PMNode[] = [];
  table.forEach((row) => row.forEach((cell) => cell.forEach((block) => {
    if (!(block.type.name === 'paragraph' && block.content.size === 0)) blocks.push(block);
  })));
  return blocks;
}

/** The innermost table the cursor (or the selected picture) is in. */
function tableAround(editor: Editor): number | null {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d -= 1) if ($from.node(d).type.name === 'table') return $from.before(d);
  return null;
}

export function removeTableKeepContent(editor: Editor): boolean {
  const pos = tableAround(editor);
  if (pos === null) return false;
  const table = editor.state.doc.nodeAt(pos);
  if (!table) return false;
  const tr = editor.state.tr;

  // a picture fitted to its box has no size of its own: it keeps the width it is shown at, in its own shape
  table.descendants((node, at) => {
    if (node.type.name !== 'inlinePicture' || !node.attrs.fit) return true;
    const img = (editor.view.nodeDOM(pos + 1 + at) as HTMLElement | null)?.querySelector('img');
    if (!img?.naturalWidth) return false;
    const font = parseFloat(getComputedStyle(img).fontSize) || 14;
    const em = cleanInlineEm((img.getBoundingClientRect().width * (img.naturalHeight / img.naturalWidth)) / font);
    tr.setNodeMarkup(pos + 1 + at, undefined, { ...node.attrs, fit: null, w: null, em });
    return false;
  });

  // a shape that lay over the table has no table to lie on any more: it goes back into the line of words
  tr.doc.nodeAt(pos)!.descendants((node, at) => {
    if (node.type.name === 'inlinePicture' && node.attrs.over) tr.setNodeMarkup(pos + 1 + at, undefined, { ...node.attrs, over: null });
    return true;
  });

  const now = tr.doc.nodeAt(pos)!;
  const blocks = tableContent(now);
  tr.replaceWith(pos, pos + now.nodeSize, blocks.length ? blocks : editor.schema.nodes.paragraph.create());
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}
