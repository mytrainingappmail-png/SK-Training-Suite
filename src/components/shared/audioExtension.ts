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
      // the Hinglish version of the same recording (optional): the reader screen offers an English | Hinglish switch
      hiSrc: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-audio-hi') ?? '', renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-audio]' }];
  },
  renderHTML({ node }) {
    return ['figure', { 'data-audio': String(node.attrs.title), ...(node.attrs.hiSrc ? { 'data-audio-hi': String(node.attrs.hiSrc) } : {}) },
      ['figcaption', {}, `🔊 ${node.attrs.title || 'Audio'}`],
      ['audio', { controls: 'true', preload: 'none', src: String(node.attrs.src) }]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('figure');
      dom.setAttribute('data-audio', String(node.attrs.title));
      if (node.attrs.hiSrc) dom.setAttribute('data-audio-hi', String(node.attrs.hiSrc));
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
      audio.preload = 'metadata'; // editor only: shows the full length before play (the saved page keeps 'none' so it stays light)
      audio.src = String(node.attrs.src);
      dom.append(caption, audio);
      if (node.attrs.hiSrc) {
        const label = document.createElement('div');
        label.textContent = 'Hinglish version (trainees can switch between the two)';
        label.style.cssText = 'margin:0.5rem 0 0.25rem;font-size:0.75rem;font-weight:600;color:#4338ca';
        const hi = document.createElement('audio');
        hi.controls = true;
        hi.preload = 'metadata';
        hi.src = String(node.attrs.hiSrc);
        hi.style.cssText = 'display:block;width:100%';
        dom.append(label, hi);
      }
      return { dom, stopEvent: (e: Event) => e.target instanceof HTMLAudioElement || e.target === remove, ignoreMutation: () => true };
    };
  },
});
