// "Left / Centre / Right" for a whole box at once (a shape, or the chosen table boxes), not only the line the cursor is on.

import type { Editor } from '@tiptap/core';
import { CellSelection } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';

export type Side = 'left' | 'center' | 'right';

/** The boxes to act on: the chosen table cells, or the box of the given kind the cursor is in. */
function boxes(editor: Editor, kinds: string[]): { node: PMNode; pos: number }[] {
  const { selection } = editor.state;
  const found: { node: PMNode; pos: number }[] = [];
  if (selection instanceof CellSelection && kinds.includes('tableCell')) {
    selection.forEachCell((node, pos) => found.push({ node, pos }));
    return found;
  }
  const { $from } = selection;
  for (let d = $from.depth; d > 0; d -= 1) if (kinds.includes($from.node(d).type.name)) return [{ node: $from.node(d), pos: $from.before(d) }];
  return found;
}

export const CELLS = ['tableCell', 'tableHeader'];

/** Every line and point in those boxes goes to the same side. */
export function alignWriting(editor: Editor, kinds: string[], side: Side) {
  const tr = editor.state.tr;
  boxes(editor, kinds).forEach(({ node, pos }) => {
    node.descendants((child, offset) => {
      // only attributes change, so every position stays where it is
      if (child.isTextblock && 'textAlign' in child.attrs) tr.setNodeMarkup(pos + 1 + offset, undefined, { ...child.attrs, textAlign: side });
      return true;
    });
  });
  if (tr.docChanged) editor.view.dispatch(tr);
  editor.view.focus();
}

/** Writing at the top, middle or bottom of the chosen table boxes. */
export function placeInCells(editor: Editor, place: 'top' | 'middle' | 'bottom') {
  editor.chain().focus().setCellAttribute('valign', place).run();
}
