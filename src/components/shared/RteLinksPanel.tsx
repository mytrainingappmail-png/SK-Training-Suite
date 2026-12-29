// Links inside the rich-text editor's content.
// Text copied from ChatGPT and similar tools often carries links (source chips, citations) that look like plain text.
// The editor shows every link highlighted (see the .rte-content a style in RichTextEditor), and this strip under the
// editor lists the links still left, so each one can be found, unlinked (keep the words) or deleted (words and all).
// It only changes the editor's content; nothing is saved until the person presses Save, as before.

import { useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import { videoEmbed } from '../../utils/videoLinks';

interface FoundLink {
  from: number;
  to: number;
  href: string;
  text: string;
}

/** Every link in the document; neighbouring pieces of one link (e.g. a bold word inside it) are joined into one entry. */
function findLinks(doc: PMNode): FoundLink[] {
  const out: FoundLink[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const mark = node.marks.find((m) => m.type.name === 'link');
    if (!mark) return;
    const href = String(mark.attrs.href ?? '');
    const text = node.text ?? '';
    const last = out[out.length - 1];
    if (last && last.to === pos && last.href === href) {
      last.to = pos + node.nodeSize;
      last.text += text;
    } else {
      out.push({ from: pos, to: pos + node.nodeSize, href, text });
    }
  });
  return out;
}

function shortHost(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
}

export default function RteLinksPanel({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const linkType = editor.schema.marks.link;
  if (!linkType) return null; // no link support in this editor - nothing to show

  const links = findLinks(editor.state.doc);
  if (links.length === 0) return null;

  function show(l: FoundLink) {
    editor.chain().focus().setTextSelection({ from: l.from, to: l.to }).scrollIntoView().run();
  }

  function unlink(l: FoundLink) {
    editor.chain().command(({ tr }) => { tr.removeMark(l.from, l.to, linkType); return true; }).run();
  }

  function remove(l: FoundLink) {
    editor.chain().command(({ tr }) => { tr.delete(l.from, l.to); return true; }).run();
  }

  function unlinkAll() {
    editor.chain().command(({ tr }) => { tr.removeMark(0, tr.doc.content.size, linkType); return true; }).run();
  }

  function removeAll() {
    if (!window.confirm(`Delete all ${links.length} linked texts? The words that are links will be removed from the content.`)) return;
    // from the end backwards, so earlier positions stay correct
    editor.chain().command(({ tr }) => {
      for (const l of [...links].sort((a, b) => b.from - a.from)) tr.delete(l.from, l.to);
      return true;
    }).run();
  }

  return (
    <div className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">🔗 {links.length} {links.length === 1 ? 'link' : 'links'} in this content</span>
        <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-md border border-amber-300 bg-white px-2 py-0.5 font-semibold hover:bg-amber-100">
          {open ? 'Hide list' : 'Show list'}
        </button>
        {links.some((l) => videoEmbed(l.href)) && <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">▶ Video links play as a player for the reader</span>}
        <span className="flex-1" />
        <button type="button" onClick={unlinkAll} title="Keep the words, remove only the links" className="rounded-md border border-amber-300 bg-white px-2 py-0.5 font-semibold hover:bg-amber-100">
          Unlink all (keep text)
        </button>
        <button type="button" onClick={removeAll} title="Delete the linked words too" className="rounded-md border border-red-200 bg-white px-2 py-0.5 font-semibold text-red-600 hover:bg-red-50">
          Delete all linked text
        </button>
      </div>

      {open && (
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
          {links.map((l, i) => (
            <li key={`${l.from}-${i}`} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1 ring-1 ring-amber-200">
              <span className="w-5 flex-shrink-0 text-right font-mono text-[10px] text-amber-600">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate" title={l.href}>
                <span className="font-semibold text-slate-800">{l.text.trim() || '(no text)'}</span>
                <span className="ml-1.5 text-slate-400">{shortHost(l.href)}</span>
              </span>
              <button type="button" onClick={() => show(l)} className="flex-shrink-0 rounded px-1.5 py-0.5 font-semibold text-indigo-600 hover:bg-indigo-50">Show</button>
              <button type="button" onClick={() => unlink(l)} title="Keep the words, remove the link" className="flex-shrink-0 rounded px-1.5 py-0.5 font-semibold text-amber-700 hover:bg-amber-100">Unlink</button>
              <button type="button" onClick={() => remove(l)} title="Delete the linked words" className="flex-shrink-0 rounded px-1.5 py-0.5 font-semibold text-red-600 hover:bg-red-50">Delete</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
