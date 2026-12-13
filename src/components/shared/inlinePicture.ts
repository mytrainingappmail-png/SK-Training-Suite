// A small picture that sits INSIDE a line of text - in front of a word, a sentence or a bullet (an icon, a tick, a logo...).
// It is a separate kind of picture from the big block picture: it flows with the words like a letter, so it is placed wherever the
// cursor is, copies and pastes like text, and its height is measured in "text heights" (em) so it stays in proportion to the words
// around it on every screen. The big block picture keeps its own tools (drag, resize, text beside it).

import { Node, mergeAttributes } from '@tiptap/core';

/** The sizes the admin can pick, as a multiple of the height of the text next to the picture. */
export const INLINE_PICTURE_SIZES = [
  { label: 'Small', em: 1.2 },
  { label: 'Medium', em: 1.6 },
  { label: 'Large', em: 2.6 },
  { label: 'Extra large', em: 4 },
] as const;

export const DEFAULT_INLINE_EM = 1.6;
const MIN_EM = 0.6;
const MAX_EM = 10;

/** Keeps a size sensible whatever was saved. */
export function cleanInlineEm(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_INLINE_EM;
  return Math.min(MAX_EM, Math.max(MIN_EM, Math.round(n * 10) / 10));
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
    const em = cleanInlineEm(node.attrs.em);
    const line = cleanInlineLine(node.attrs.line);
    return [
      'img',
      mergeAttributes(
        { src: HTMLAttributes.src, alt: HTMLAttributes.alt ?? '' },
        {
          'data-inline': '1',
          'data-em': String(em),
          'data-line': line,
          // inline styles so it looks the same in every reader, e-mail and print view
          style: `display:inline-block;height:${em}em;width:auto;max-width:100%;object-fit:contain;vertical-align:${line};margin:0 0.25em;border-radius:4px${node.attrs.opacity ? `;opacity:${Number(node.attrs.opacity)}` : ''}`,
        },
      ),
    ];
  },

  addCommands() {
    return {
      insertInlinePicture:
        (src: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { src, em: DEFAULT_INLINE_EM, line: 'middle' } }),
    };
  },
});
