import type { EditorState } from '@tiptap/pm/state';

/** The selection widened to whole blocks of the page (a whole box, a whole table). */
export function blockRange(state: EditorState): { from: number; to: number } {
  const { $from, $to, from, to } = state.selection;
  return { from: $from.depth ? $from.before(1) : from, to: $to.depth ? $to.after(1) : to };
}
