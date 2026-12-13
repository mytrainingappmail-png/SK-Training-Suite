// "Improve full text": shows the new wording line by line first; nothing changes until "Use this". Undo brings the old text back.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { collectBlocks, decodeBlock, groupBlocks, type Block } from './aiBlocks';
import { callImproveWriting } from './ImproveWriting';

interface Done { block: Block; answer: string }

export default function ImproveFullText({ editor, from, to, onClose }: { editor: Editor; from: number; to: number; onClose: () => void }) {
  const [blocks] = useState(() => collectBlocks(editor.state.doc, from, to));
  const [done, setDone] = useState<Done[]>([]);
  const [part, setPart] = useState(0);
  const [error, setError] = useState('');
  const groups = groupBlocks(blocks);
  const finished = part >= groups.length;

  useEffect(() => {
    let off = false;
    (async () => {
      let i = 0;
      for (const group of groupBlocks(blocks)) {
        const answer = await callImproveWriting<{ blocks?: string[] }>({ blocks: group.map((b) => b.text) });
        if (off) return;
        if (answer.blocks?.length !== group.length) throw new Error('The AI answer was not complete. Please try again.');
        setDone((d) => [...d, ...group.map((block, n) => ({ block, answer: answer.blocks![n] }))]);
        setPart(++i);
      }
    })().catch((e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [blocks]);

  // only the answers that kept every tag can be used
  const usable = done.filter((d) => decodeBlock(editor.schema, d.answer, d.block));
  const skipped = done.length - usable.length;

  function use() {
    const tr = editor.state.tr;
    // from the end, so earlier places do not move
    [...usable].sort((a, b) => b.block.pos - a.block.pos).forEach(({ block, answer }) => {
      const now = tr.doc.nodeAt(block.pos);
      const nodes = decodeBlock(editor.schema, answer, block);
      if (now && now.eq(block.node) && nodes) tr.replaceWith(block.pos + 1, block.pos + now.nodeSize - 1, nodes);
    });
    editor.view.dispatch(tr);
    onClose();
  }

  const plain = (s: string) => s.replace(/⟦x\d+\/⟧/g, ' ').replace(/⟦\/?\d+⟧/g, '');

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 p-3">
      <div role="dialog" aria-label="Improve full text" className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white p-4 text-left shadow-2xl">
        <p className="text-sm font-bold text-slate-800">✨ Improve full text</p>
        {!blocks.length && <p className="py-4 text-sm text-slate-500">There is nothing written to improve yet.</p>}
        {!!blocks.length && !finished && !error && <p className="py-2 text-xs font-semibold text-indigo-600">Writing a better version… part {part + 1} of {groups.length}</p>}
        {error && <p className="py-2 text-xs font-semibold text-red-600">{error}</p>}
        <div className="my-2 min-h-0 flex-1 space-y-2 overflow-y-auto">
          {usable.map((d) => <p key={d.block.pos} className="rounded-lg bg-slate-50 p-2 text-sm text-slate-800">{plain(d.answer)}</p>)}
        </div>
        {skipped > 0 && <p className="mb-2 text-xs text-amber-700">{skipped} line{skipped > 1 ? 's' : ''} will stay as before (the AI changed their formatting).</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
          {usable.length > 0 && (finished || !!error) && <button type="button" onClick={use} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">Use this</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
