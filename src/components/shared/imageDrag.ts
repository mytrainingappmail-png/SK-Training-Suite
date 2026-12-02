// Moving a picture / shape with the mouse (or a finger), Word style: grab the "Move" grip, drag it to any place between the
// paragraphs (a line shows where it will land) and to the left, centre or right of the page. Built on pointer events so it works the
// same with a mouse and on a phone.

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';

/** A drawn shape is a small inline SVG. Without this attribute it would only grow evenly; with it, it can be made thin, long or fat. */
export function stretchableShape(src: string): string {
  const prefix = 'data:image/svg+xml,';
  if (!src.startsWith(prefix)) return src;
  const svg = decodeURIComponent(src.slice(prefix.length));
  if (/preserveAspectRatio=/.test(svg)) return src;
  return prefix + encodeURIComponent(svg.replace('<svg ', '<svg preserveAspectRatio="none" '));
}

interface Drop { pos: number; y: number; left: number; width: number }

/** Where would the picture land if released at this height: before the first top-level block whose middle is below the pointer. */
function dropAt(editor: Editor, clientY: number): Drop {
  const view = editor.view;
  const box = view.dom.getBoundingClientRect();
  let offset = 0;
  let last = { pos: 0, y: box.top };
  for (let i = 0; i < view.state.doc.childCount; i += 1) {
    const node = view.state.doc.child(i);
    const el = view.nodeDOM(offset) as HTMLElement | null;
    const r = el?.getBoundingClientRect?.();
    if (r && r.height >= 0) {
      if (clientY < r.top + r.height / 2) return { pos: offset, y: r.top - 2, left: box.left, width: box.width };
      last = { pos: offset + node.nodeSize, y: r.bottom + 2 };
    }
    offset += node.nodeSize;
  }
  return { ...last, left: box.left, width: box.width };
}

export function attachMoveGrip(host: HTMLElement, editor: Editor, getPos: () => number | undefined) {
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.setAttribute('data-move-grip', '');
  grip.setAttribute('contenteditable', 'false');
  grip.title = 'Hold and drag to move it';
  grip.textContent = '✥ Move';
  host.appendChild(grip);

  grip.addEventListener('pointerdown', (down) => {
    if (!editor.isEditable) return;
    down.preventDefault();
    down.stopPropagation();
    const start = getPos();
    if (start === undefined) return;
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, start)));

    const line = document.createElement('div');
    line.style.cssText = 'position:fixed;height:4px;border-radius:2px;background:#4F46E5;pointer-events:none;z-index:9999;display:none';
    document.body.appendChild(line);
    const scroller = editor.view.dom.closest('.overflow-y-auto') as HTMLElement | null;
    let moved = false;

    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return;
      moved = true;
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (e.clientY < r.top + 40) scroller.scrollTop -= 14;
        else if (e.clientY > r.bottom - 40) scroller.scrollTop += 14;
      }
      const d = dropAt(editor, e.clientY);
      const third = (e.clientX - d.left) / d.width;
      const segment = third < 0.34 ? 0 : third > 0.66 ? 2 : 1;
      line.style.display = 'block';
      line.style.top = `${d.y}px`;
      line.style.left = `${d.left + (d.width / 3) * segment}px`;
      line.style.width = `${d.width / 3}px`;
    };

    const onUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      line.remove();
      if (!moved) return;
      const from = getPos();
      if (from === undefined) return;
      const node = editor.state.doc.nodeAt(from);
      if (!node) return;
      const d = dropAt(editor, e.clientY);
      const third = (e.clientX - d.left) / d.width;
      const align = third < 0.34 ? null : third > 0.66 ? 'right' : 'center';
      const moving = node.type.create({ ...node.attrs, align }, node.content, node.marks);
      const tr = editor.state.tr;
      if (d.pos >= from && d.pos <= from + node.nodeSize) {
        tr.setNodeMarkup(from, undefined, moving.attrs);   // released on its own place: only left / centre / right changes
        tr.setSelection(NodeSelection.create(tr.doc, from));
      } else {
        tr.delete(from, from + node.nodeSize);
        const to = tr.mapping.map(d.pos);
        tr.insert(to, moving);
        tr.setSelection(NodeSelection.create(tr.doc, to));
      }
      editor.view.dispatch(tr.scrollIntoView());
    };
    const onCancel = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      line.remove();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}
