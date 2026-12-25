// A small picture that sits INSIDE a line of text - in front of a word, a sentence or a bullet (an icon, a tick, a logo...).
// It is a separate kind of picture from the big block picture: it flows with the words like a letter, so it is placed wherever the
// cursor is, copies and pastes like text, and its size is measured in "text heights" (em) so it stays in proportion to the words
// around it on every screen. With the mouse its width and height can be changed separately (the three round points on it).
// The big block picture keeps its own tools (drag, resize, text beside it).

import { Node, mergeAttributes } from '@tiptap/core';
import { stretchableShape } from './stretchableShape';
import { cleanFrame } from './frames';
import { NodeSelection } from '@tiptap/pm/state';
import { cellNear, cellPosOf, formatOver, overCss, overFromRect, overResize, parseOver, putOver } from './overTable';

/** The sizes the admin can pick, as a multiple of the height of the text next to the picture. */
export const INLINE_PICTURE_SIZES = [
  { label: 'Small', em: 1.2 },
  { label: 'Medium', em: 1.6 },
  { label: 'Large', em: 2.6 },
  { label: 'Extra large', em: 4 },
] as const;

export const DEFAULT_INLINE_EM = 1.6;
const MIN_EM = 0.6;
const MAX_EM = 30;
const MAX_WIDTH_EM = 60;

/** Keeps a size sensible whatever was saved. */
export function cleanInlineEm(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_INLINE_EM;
  return Math.min(MAX_EM, Math.max(MIN_EM, Math.round(n * 10) / 10));
}

/** A width set by hand. null = not set: the picture keeps its own shape. */
export function cleanInlineWidth(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_WIDTH_EM, Math.max(MIN_EM, Math.round(n * 10) / 10));
}

/** 'width' = as wide as the box it is in, in its own shape. 'stretch' = covers a whole table box by pulling the picture. No way of
 * fitting ever cuts it. 'box' is the old "fill" that cut the sides: those pictures are shown whole again. */
export function cleanInlineFit(value: unknown): 'width' | 'stretch' | null {
  if (value === 'box') return 'width';
  return value === 'width' || value === 'stretch' ? value : null;
}

export type ResizeSide = 'width' | 'height' | 'both';

/** The size (in text heights) after a point on the picture was pulled. Pixels in, what to save out. */
export function inlineResize(side: ResizeSide, start: { width: number; height: number }, dx: number, dy: number, fontPx: number, hadWidth: boolean) {
  const font = fontPx || 14;
  let width = start.width + (side === 'height' ? 0 : dx);
  let height = start.height + (side === 'width' ? 0 : dy);
  if (side === 'both') {
    // the corner keeps the shape: follow whichever direction was pulled more
    const across = dx / (start.width || 1);
    const down = dy / (start.height || 1);
    const scale = Math.max(0.05, 1 + (Math.abs(across) > Math.abs(down) ? across : down));
    width = start.width * scale;
    height = start.height * scale;
  }
  const em = cleanInlineEm(Math.max(1, height) / font);
  // a picture that was never stretched needs no width after a corner pull - the browser keeps its shape
  const w = side === 'both' && !hadWidth ? null : cleanInlineWidth(Math.max(1, width) / font);
  return { em, w };
}

export type InlinePictureLine = 'middle' | 'bottom' | 'top';
export const INLINE_PICTURE_LINES: { id: InlinePictureLine; label: string }[] = [
  { id: 'middle', label: 'Centre with the words' },
  { id: 'bottom', label: 'Sit on the line' },
  { id: 'top', label: 'Top of the words' },
];

export function cleanInlineLine(value: unknown): InlinePictureLine {
  return value === 'bottom' || value === 'top' ? value : 'middle';
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlinePicture: {
      insertInlinePicture: (src: string) => ReturnType;
    };
  }
}

/** What is written on the saved picture. Inline styles so it looks the same in every reader, e-mail and print view. */
function imgAttributes(attrs: Record<string, unknown>): Record<string, string> {
  const em = cleanInlineEm(attrs.em);
  const w = cleanInlineWidth(attrs.w);
  const line = cleanInlineLine(attrs.line);
  const fit = cleanInlineFit(attrs.fit);
  const over = parseOver(attrs.over);
  const frame = cleanFrame('picture', attrs.frame);
  if (over) {
    // lying over a table: it has its own place and takes no room in the text
    return {
      src: String(attrs.src ?? ''),
      alt: String(attrs.alt ?? ''),
      'data-inline': '1',
      'data-em': String(em),
      'data-over': formatOver(over),
      ...(frame ? { 'data-frame': frame } : {}),
      'data-line': line,
      style: `${overCss(over)}${attrs.opacity ? `;opacity:${Number(attrs.opacity)}` : ''}`,
    };
  }
  // a width set by hand stretches the picture; on a narrow screen both sides shrink together
  // ("stretch to fill" is finished by the style sheet, which knows the height of the box)
  const size = fit ? 'width:100%;height:auto'
    : w ? `width:${w}em;height:auto;aspect-ratio:${w}/${em};object-fit:fill` : `height:${em}em;width:auto;object-fit:contain`;
  return {
    src: String(attrs.src ?? ''),
    alt: String(attrs.alt ?? ''),
    'data-inline': '1',
    'data-em': String(em),
    ...(w ? { 'data-w': String(w) } : {}),
    ...(fit ? { 'data-fit': fit } : {}),
    ...(frame ? { 'data-frame': frame } : {}),
    'data-line': line,
    style: `display:${fit ? 'block' : 'inline-block'};${size};max-width:100%;vertical-align:${line};margin:${fit ? '0' : '0 0.25em'};border-radius:4px${attrs.opacity ? `;opacity:${Number(attrs.opacity)}` : ''}`,
  };
}

export const InlinePicture = Node.create({
  name: 'inlinePicture',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  priority: 1100, // asked before the big picture, which skips pictures marked data-inline

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      em: {
        default: DEFAULT_INLINE_EM,
        parseHTML: (el: HTMLElement) => cleanInlineEm(el.getAttribute('data-em')),
      },
      w: {
        default: null,
        parseHTML: (el: HTMLElement) => cleanInlineWidth(el.getAttribute('data-w')),
      },
      fit: {
        default: null,
        parseHTML: (el: HTMLElement) => cleanInlineFit(el.getAttribute('data-fit')),
      },
      // lying over a table: "x,y,w,h" (see overTable.ts). null = in the line of words
      over: {
        default: null,
        parseHTML: (el: HTMLElement) => { const o = parseOver(el.getAttribute('data-over')); return o ? formatOver(o) : null; },
      },
      frame: {
        default: null,
        parseHTML: (el: HTMLElement) => cleanFrame('picture', el.getAttribute('data-frame')),
      },
      line: {
        default: 'middle',
        parseHTML: (el: HTMLElement) => cleanInlineLine(el.getAttribute('data-line')),
      },
      opacity: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const v = parseFloat(el.style.opacity);
          return Number.isFinite(v) && v > 0 && v < 1 ? v : null;
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'img[data-inline]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['img', mergeAttributes(imgAttributes({ ...node.attrs, src: HTMLAttributes.src, alt: HTMLAttributes.alt }))];
  },

  // in the editor only: the picture with three round points to pull - width, height, or both
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const box = document.createElement('span');
      box.className = 'inline-pic';
      const img = document.createElement('img');
      box.appendChild(img);
      const draw = (attrs: Record<string, unknown>) => {
        const next = imgAttributes(attrs);
        ['data-w', 'data-fit', 'data-over', 'data-frame'].forEach((key) => { if (!(key in next)) img.removeAttribute(key); });
        Object.entries(next).forEach(([key, value]) => { if (img.getAttribute(key) !== value) img.setAttribute(key, value); });
        // the box stands in the line of text, the picture just fills it
        const over = parseOver(attrs.over);
        box.classList.toggle('is-over', !!over);
        box.style.cssText = over ? overCss(over) : '';
        if (over) {
          img.style.cssText = `display:block;width:100%;height:100%;max-width:none;margin:0;object-fit:fill${attrs.opacity ? `;opacity:${Number(attrs.opacity)}` : ''}`;
          return;
        }
        box.style.verticalAlign = cleanInlineLine(attrs.line);
        img.style.margin = '0';
        img.style.display = 'block';
      };
      const show = () => draw(current.attrs);
      show();

      (['width', 'height', 'both'] as ResizeSide[]).forEach((side) => {
        const point = document.createElement('span');
        point.dataset.pull = side;
        point.contentEditable = 'false';
        point.title = side === 'width' ? 'Pull to change the width' : side === 'height' ? 'Pull to change the height' : 'Pull to make it bigger or smaller';
        point.addEventListener('pointerdown', (down) => {
          if (!editor.isEditable) return;
          down.preventDefault();
          down.stopPropagation();
          const over = parseOver(current.attrs.over);
          const cell = box.closest<HTMLElement>('td, th');
          if (over && cell) {
            const cellWidth = cell.getBoundingClientRect().width;
            let next = over;
            const move = (e: PointerEvent) => { next = overResize(side, over, e.clientX - down.clientX, e.clientY - down.clientY, cellWidth); draw({ ...current.attrs, over: formatOver(next) }); };
            const up = () => {
              window.removeEventListener('pointermove', move);
              window.removeEventListener('pointerup', up);
              window.removeEventListener('pointercancel', up);
              const pos = getPos();
              if (pos === undefined || next === over) { show(); return; }
              editor.chain().setNodeSelection(pos).updateAttributes('inlinePicture', { over: formatOver(next) }).setNodeSelection(pos).run();
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', up);
            return;
          }
          const rect = img.getBoundingClientRect();
          const start = { width: rect.width, height: rect.height };
          const fontPx = parseFloat(getComputedStyle(img).fontSize);
          let size: ReturnType<typeof inlineResize> | null = null;
          const move = (e: PointerEvent) => {
            const dx = e.clientX - down.clientX;
            const dy = e.clientY - down.clientY;
            if (!size && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
            size = inlineResize(side, start, dx, dy, fontPx, !!cleanInlineWidth(current.attrs.w));
            draw({ ...current.attrs, ...size, fit: null });
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            const pos = getPos();
            if (!size || pos === undefined) { show(); return; }
            // a drawn shape only stretches when it is told it may
            const src = String(current.attrs.src);
            editor.chain().setNodeSelection(pos).updateAttributes('inlinePicture', { ...size, fit: null, ...(size.w ? { src: stretchableShape(src) } : {}) }).setNodeSelection(pos).run();
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
          window.addEventListener('pointercancel', up);
        });
        box.appendChild(point);
      });

      // over a table the picture itself is grabbed and put anywhere on it (mouse or finger)
      img.draggable = false;
      img.addEventListener('pointerdown', (down) => {
        if (!parseOver(current.attrs.over) || !editor.isEditable || down.button !== 0) return;
        down.preventDefault();
        down.stopPropagation();
        const start = getPos();
        if (start === undefined) return;
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, start)));
        editor.view.focus();
        const rect = box.getBoundingClientRect();
        let dx = 0;
        let dy = 0;
        let moved = false;
        const move = (e: PointerEvent) => {
          dx = e.clientX - down.clientX;
          dy = e.clientY - down.clientY;
          if (!moved && Math.hypot(dx, dy) < 3) return;
          moved = true;
          box.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          const pos = getPos();
          if (!moved || pos === undefined) return;
          const shown = { left: rect.left + dx, top: rect.top + dy, width: rect.width, height: rect.height };
          const own = box.closest<HTMLElement>('td, th');
          const target = cellNear(editor.view, shown.left + shown.width / 2, shown.top + shown.height / 2) ?? own;
          if (!target) { show(); return; }
          const attrs = { ...current.attrs, over: formatOver(overFromRect(shown, target.getBoundingClientRect())) };
          const cellPos = cellPosOf(editor.view, target);
          if (target !== own && cellPos !== null) { putOver(editor, cellPos, attrs, { from: pos, to: pos + 1 }); return; }
          editor.chain().setNodeSelection(pos).updateAttributes('inlinePicture', { over: attrs.over }).setNodeSelection(pos).run();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });

      return {
        dom: box,
        update: (updated) => {
          if (updated.type !== current.type) return false;
          current = updated;
          show();
          return true;
        },
        // pulling a point must not start dragging the picture to another place in the text
        stopEvent: (event) => !!(event.target as HTMLElement | null)?.dataset?.pull || (!!parseOver(current.attrs.over) && /^(mousedown|pointerdown|dragstart|touchstart)$/.test(event.type)),
        ignoreMutation: () => true,
      };
    };
  },

  addCommands() {
    return {
      insertInlinePicture:
        (src: string) =>
        ({ commands, state }) => {
          // put into an empty table box, the picture is what the box is for: it fits the box by itself
          const { $from } = state.selection;
          let emptyBox = false;
          for (let d = $from.depth; d > 0; d -= 1) {
            const node = $from.node(d);
            if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') { emptyBox = node.childCount === 1 && node.firstChild?.content.size === 0; break; }
          }
          return commands.insertContent({ type: this.name, attrs: { src, em: DEFAULT_INLINE_EM, line: 'middle', fit: emptyBox ? 'width' : null } });
        },
    };
  },
});
