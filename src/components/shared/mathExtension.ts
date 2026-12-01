// A maths formula inside the rich-text editor: one small "atom" that holds the LaTeX code and shows it drawn by KaTeX.
// It is saved as <span data-math data-latex="..."></span>; readers draw it again (see utils/sanitizeHtml + utils/mathRender).
// Pasting a formula copied from a website or another document works because KaTeX keeps the original LaTeX in a hidden
// <annotation encoding="application/x-tex"> tag - the rules below read it back from there.

import { Node } from '@tiptap/core';
import { renderLatex } from '../../utils/mathRender';

function latexFromKatex(el: HTMLElement): string | false {
  const ann = el.querySelector('annotation[encoding="application/x-tex"]');
  const code = ann?.textContent?.trim();
  return code || false;
}

function styleFor(dom: HTMLElement, display: boolean) {
  dom.style.display = display ? 'block' : 'inline-block';
  dom.style.textAlign = display ? 'center' : '';
  dom.style.margin = display ? '0.75rem 0' : '0 0.1em';
  dom.style.overflowX = display ? 'auto' : '';
}

export const MathNode = Node.create({
  name: 'math',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      latex: { default: '' },
      display: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-math]',
        priority: 1000,
        getAttrs: (el) => {
          const e = el as HTMLElement;
          const latex = e.getAttribute('data-latex') ?? '';
          return latex ? { latex, display: e.getAttribute('data-display') === '1' } : false;
        },
      },
      // copied from any page that shows formulas (KaTeX): a block formula …
      {
        tag: 'span.katex-display',
        priority: 1100,
        getAttrs: (el) => {
          const latex = latexFromKatex(el as HTMLElement);
          return latex ? { latex, display: true } : false;
        },
      },
      // … or an in-line one
      {
        tag: 'span.katex',
        priority: 1050,
        getAttrs: (el) => {
          const latex = latexFromKatex(el as HTMLElement);
          return latex ? { latex, display: false } : false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    const attrs: Record<string, string> = { 'data-math': '', 'data-latex': String(node.attrs.latex ?? '') };
    if (node.attrs.display) attrs['data-display'] = '1';
    return ['span', attrs];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.setAttribute('data-math', '');
      dom.setAttribute('role', 'math');
      dom.title = 'Double-click to edit this formula';
      const draw = (n: typeof node) => {
        const latex = String(n.attrs.latex ?? '');
        dom.innerHTML = renderLatex(latex, !!n.attrs.display) || `<code>${latex.replace(/</g, '&lt;')}</code>`;
        dom.setAttribute('aria-label', latex);
        styleFor(dom, !!n.attrs.display);
      };
      draw(node);
      return {
        dom,
        update: (updated) => {
          if (updated.type !== node.type) return false;
          node = updated;
          draw(updated);
          return true;
        },
      };
    };
  },
});
