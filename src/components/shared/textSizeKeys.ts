// Smaller / bigger letters from the keyboard (Ctrl+[ and Ctrl+], as in Word) and the A− / A+ buttons.
// Inside a shape the whole shape's writing changes; anywhere else, the selected words (or what is typed next).

import { Extension, type Editor } from '@tiptap/core';
import { currentShape, setShape } from './diagramExtension';
import { SHAPE_TEXT } from './shapeFit';

const SIZES = [10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48, 60, 72];

export function nextSize(now: number, dir: 1 | -1): number {
  if (dir > 0) return SIZES.find((s) => s > now + 0.5) ?? SIZES[SIZES.length - 1];
  return [...SIZES].reverse().find((s) => s < now - 0.5) ?? SIZES[0];
}

export function stepTextSize(editor: Editor, dir: 1 | -1): boolean {
  const shape = currentShape(editor);
  if (shape) {
    const now = Number(shape.node.attrs.fs) || SHAPE_TEXT;
    const size = Math.round(Math.min(8, Math.max(1.2, now + dir * 0.3)) * 10) / 10;
    setShape(editor, { size, fs: size });
    return true;
  }
  let now = parseFloat(String(editor.getAttributes('textStyle').fontSize ?? ''));
  if (!now) {
    const at = editor.view.domAtPos(editor.state.selection.from).node;
    const el = at instanceof HTMLElement ? at : at.parentElement;
    now = el ? parseFloat(getComputedStyle(el).fontSize) : 16;
  }
  return editor.chain().setFontSize(`${nextSize(now, dir)}px`).run();
}

export const TextSizeKeys = Extension.create({
  name: 'textSizeKeys',
  addKeyboardShortcuts() {
    const step = (dir: 1 | -1) => () => stepTextSize(this.editor, dir);
    return {
      'Mod-]': step(1), 'Mod-[': step(-1),
      'Mod-Shift-.': step(1), 'Mod-Shift-,': step(-1),
    };
  },
});
