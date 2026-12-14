// An audio player on the page (a call recording or a script read out). Saved as a plain <figure> with <audio>, so
// every reader screen shows it. Registered in every editor so the audio is never lost when a page is edited.

import { Node } from '@tiptap/core';

export const AudioClip = Node.create({
  name: 'audioClip',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      src: { default: '', parseHTML: (el: HTMLElement) => el.querySelector('audio')?.getAttribute('src') ?? '', renderHTML: () => ({}) },
      title: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-audio') ?? '', renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-audio]' }];
  },
  renderHTML({ node }) {
    return ['figure', { 'data-audio': String(node.attrs.title) },
      ['figcaption', {}, `🔊 ${node.attrs.title || 'Audio'}`],
      ['audio', { controls: 'true', preload: 'none', src: String(node.attrs.src) }]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('figure');
      dom.setAttribute('data-audio', String(node.attrs.title));
      const caption = document.createElement('figcaption');
      caption.textContent = `🔊 ${node.attrs.title || 'Audio'}`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        const pos = getPos();
        if (pos !== undefined && window.confirm('Remove this audio from the page?')) editor.chain().focus().deleteRange({ from: pos, to: pos + 1 }).run();
      });
      if (editor.isEditable) caption.appendChild(remove);
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.preload = 'none';
      audio.src = String(node.attrs.src);
      dom.append(caption, audio);
      return { dom, stopEvent: (e: Event) => e.target === audio || e.target === remove, ignoreMutation: () => true };
    };
  },
});
