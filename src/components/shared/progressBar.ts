// A plain progress bar inside written content (the bars of a pasted chart). Saved as <div data-bar="60">, with its look
// in the element's own style so it shows the same wherever the content is read. In the editor, clicking sets its length.
import { Node } from '@tiptap/core';

const FILL = '#16A34A';
const TRACK = '#F1F5F9';

export const clampPercent = (value: unknown) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
};

const barStyle = (p: number) => `background: linear-gradient(to right, ${FILL} ${p}%, ${TRACK} ${p}%)`;

export const barHtml = (percent: number) => {
  const p = clampPercent(percent);
  return `<div data-bar="${p}" class="rt-bar" style="${barStyle(p)}"></div>`;
};

export const ProgressBar = Node.create({
  name: 'progressBar',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return { percent: { default: 0, parseHTML: (el: HTMLElement) => clampPercent(el.getAttribute('data-bar')), renderHTML: () => ({}) } };
  },

  parseHTML() {
    return [{ tag: 'div[data-bar]' }];
  },

  renderHTML({ node }) {
    const p = clampPercent(node.attrs.percent);
    return ['div', { 'data-bar': String(p), class: 'rt-bar', style: barStyle(p) }];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const el = document.createElement('div');
      el.className = 'rt-bar';
      const show = (p: number) => {
        el.style.background = barStyle(p).replace('background: ', '');
        el.title = `${p}% - click on the bar to change its length`;
      };
      el.style.cursor = 'pointer';
      show(clampPercent(node.attrs.percent));
      el.addEventListener('click', (e) => {
        const box = el.getBoundingClientRect();
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (!editor.isEditable || pos === undefined || !box.width) return;
        const percent = clampPercent(((e.clientX - box.left) / box.width) * 100);
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { percent }));
      });
      return {
        dom: el,
        update: (next) => {
          if (next.type.name !== 'progressBar') return false;
          show(clampPercent(next.attrs.percent));
          return true;
        },
      };
    };
  },
});
