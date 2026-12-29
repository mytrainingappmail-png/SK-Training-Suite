// The editing bar of a picture, shape, formula or table opens on a double click (double tap on a phone), not on every
// single click. It stays while you work on that thing and closes as soon as you click somewhere else.

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { currentShape } from './diagramExtension';

export interface Tap { el: unknown; t: number; x: number; y: number }

/** Two taps on the same thing, close together in time and place. */
export function isDoubleTap(first: Tap | null, second: Tap): boolean {
  return !!first && first.el === second.el && second.t - first.t < 500 && Math.hypot(second.x - first.x, second.y - first.y) < 30;
}

/** The thing under the pointer that has tools of its own. */
function toolTarget(el: Element | null): Element | null {
  if (!el?.closest) return null;
  return el.closest('[data-sidepic-pic]') ?? el.closest('.inline-pic') ?? el.closest('[data-shape]') ?? el.closest('[data-resize-wrapper]') ?? el.closest('[data-math]') ?? el.closest('img') ?? el.closest('table');
}

/** Is the cursor on something that has such a bar? */
export function hasTools(editor: Editor): boolean {
  return editor.isActive('sidePicture') || editor.isActive('image') || editor.isActive('inlinePicture') || editor.isActive('math') || !!currentShape(editor) || editor.can().deleteTable();
}

export function useDoubleClickTools(editor: Editor | null): boolean {
  const [open, setOpen] = useState(false);
  const opened = useRef<Element | null>(null);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    let last: Tap | null = null;
    const close = () => { opened.current = null; setOpen(false); };
    const down = (e: PointerEvent) => { if (opened.current && toolTarget(e.target as Element) !== opened.current) close(); };
    const up = (e: PointerEvent) => {
      const el = toolTarget(e.target as Element);
      if (!el || e.button !== 0) { last = null; return; }
      const tap = { el, t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (!isDoubleTap(last, tap)) { last = tap; return; }
      last = null;
      // the double click that opens the bar should not also select a word (its little popup would cover the thing);
      // once the bar is open, a double click selects a word as usual
      if (opened.current !== el) {
        window.setTimeout(() => {
          const { selection } = editor.state;
          if (!editor.isDestroyed && selection instanceof TextSelection && !selection.empty) editor.commands.setTextSelection(selection.to);
        }, 30);
      }
      opened.current = el;
      setOpen(true);
    };
    const moved = () => { if (!hasTools(editor)) close(); };
    // listened on the way down: a shape keeps its own pointer events to itself
    dom.addEventListener('pointerdown', down, true);
    dom.addEventListener('pointerup', up, true);
    editor.on('selectionUpdate', moved);
    return () => {
      dom.removeEventListener('pointerdown', down, true);
      dom.removeEventListener('pointerup', up, true);
      editor.off('selectionUpdate', moved);
    };
  }, [editor]);

  return open;
}
