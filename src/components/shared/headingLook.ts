// Ready heading designs. A heading carries one word (data-hs="band") and the style sheet draws it, so the editor, the reader
// and the small samples in the "Heading" menu look alike.

import { Extension } from '@tiptap/core';

export const HEADING_LOOKS = [
  ['', 'Plain'],
  ['underline', 'Underline'],
  ['side', 'Side bar'],
  ['band', 'Colour band'],
  ['centre', 'Centre line'],
] as const;

export const HEADING_LEVELS = [
  [1, 'Title'],
  [2, 'Heading'],
  [3, 'Sub-heading'],
] as const;

export const cleanHeadingLook = (value: unknown): string | null => HEADING_LOOKS.some(([key]) => key !== '' && key === value) ? String(value) : null;

export const HeadingLook = Extension.create({
  name: 'headingLook',
  addGlobalAttributes() {
    return [{
      types: ['heading'],
      attributes: {
        hs: {
          default: null,
          parseHTML: (el: HTMLElement) => cleanHeadingLook(el.getAttribute('data-hs')),
          renderHTML: (attrs: Record<string, unknown>) => (cleanHeadingLook(attrs.hs) ? { 'data-hs': String(attrs.hs) } : {}),
        },
      },
    }];
  },
});
