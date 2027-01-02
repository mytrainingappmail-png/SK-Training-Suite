// "⭐ My designs": save the selected part of a page under a name, and put it into any page later.

import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { DOMSerializer } from '@tiptap/pm/model';
import { DESIGN_NAME_MAX, deleteDesign, designHtml, listDesigns, saveDesign, type DesignName } from '../../services/myDesigns/myDesignService';
import { blockRange } from './blockRange';

/** The whole blocks the selection (or the cursor) is in, as saved HTML. Empty text = nothing to save. */
function selectedHtml(editor: Editor): string {
  const { from, to } = blockRange(editor.state);
  const part = editor.state.doc.slice(from, to).content;
  let something = false;
  part.descendants((n) => { if (n.isText || (n.isAtom && n.type.name !== 'hardBreak')) something = true; });
  if (!something) return '';
  const box = document.createElement('div');
  box.appendChild(DOMSerializer.fromSchema(editor.schema).serializeFragment(part));
  return box.innerHTML;
}

/** A saved design goes on its own lines: below the block the cursor is in, or into an empty line. */
function putDesign(editor: Editor, html: string) {
  const { $to } = editor.state.selection;
  const emptyLine = $to.depth === 1 && $to.parent.type.name === 'paragraph' && !$to.parent.content.size;
  if (emptyLine) editor.chain().focus().insertContent(html).run();
  else editor.chain().focus().insertContentAt(blockRange(editor.state).to, html).run();
}

export default function MyDesignsMenu({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [list, setList] = useState<DesignName[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let off = false;
    listDesigns().then((d) => { if (!off) setList(d); }, (e: Error) => { if (!off) { setList([]); setProblem(e.message); } });
    return () => { off = true; };
  }, []);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setProblem('');
    setNote('');
    try { await job(); } catch (e) { setProblem(e instanceof Error ? e.message : 'Please try again.'); }
    setBusy(false);
  }

  const save = () => run(async () => {
    const html = selectedHtml(editor);
    if (!html) throw new Error('First click inside the box or table you want to save, or select the lines.');
    await saveDesign(name, html);
    setName('');
    setNote('Saved.');
    setList(await listDesigns());
  });

  return (
    <div className="w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-3 text-left shadow-xl" data-my-designs>
      <p className="text-xs font-semibold text-slate-400">Save the selected part</p>
      <p className="mb-1.5 mt-0.5 text-[11px] text-slate-500">Click inside a box or table, or select several lines, then give it a name.</p>
      <div className="flex gap-1.5">
        <input value={name} maxLength={DESIGN_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="e.g. Closing line box" className="min-w-0 flex-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-800" />
        <button type="button" disabled={busy || !name.trim()} onClick={() => void save()} className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Save</button>
      </div>
      {problem && <p className="mt-1.5 text-[11px] font-semibold text-red-600">{problem}</p>}
      {note && <p className="mt-1.5 text-[11px] font-semibold text-emerald-700">{note}</p>}
      <p className="mb-1 mt-3 text-xs font-semibold text-slate-400">My designs</p>
      {!list && <p className="text-xs text-slate-500">Loading…</p>}
      {list && !list.length && <p className="text-xs text-slate-500">Nothing saved yet.</p>}
      <div className="max-h-56 overflow-y-auto">
        {list?.map((d) => (
          <div key={d.id} className="flex items-center gap-1">
            <button type="button" disabled={busy} title="Put this into the page" onClick={() => void run(async () => { const html = await designHtml(d.id); putDesign(editor, html); onClose(); })}
              className="min-w-0 flex-1 truncate rounded px-2 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100">{d.name}</button>
            <button type="button" disabled={busy} aria-label={`Delete design ${d.name}`} title="Delete" onClick={() => { if (window.confirm(`Delete the design "${d.name}"? Pages where you already used it do not change. This cannot be undone.`)) void run(async () => { await deleteDesign(d.id); setList(await listDesigns()); }); }}
              className="rounded px-2 py-1.5 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600">🗑</button>
          </div>
        ))}
      </div>
    </div>
  );
}
