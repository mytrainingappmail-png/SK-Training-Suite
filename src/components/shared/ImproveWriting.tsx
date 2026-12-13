// The "✨ Improve writing" panel in the selection popup: shows the better wording first; nothing changes until "Use this".

import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { supabase } from '../../lib/supabase';

export async function callImproveWriting<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('improve-writing', { body });
  if (error) {
    const context = (error as { context?: Response }).context;
    const reason = context ? await context.json().catch(() => null) as { error?: string } | null : null;
    throw new Error(reason?.error ?? 'The AI could not be reached. Please try again.');
  }
  return data as T;
}

async function improve(text: string): Promise<string> {
  const out = (await callImproveWriting<{ text?: string } | null>({ text }))?.text;
  if (!out) throw new Error('The AI gave no answer. Please try again.');
  return out;
}

export default function ImproveWriting({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  // the words chosen when the panel was opened
  const [range] = useState(() => ({ from: editor.state.selection.from, to: editor.state.selection.to }));
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    const text = editor.state.doc.textBetween(range.from, range.to, '\n\n').trim();
    improve(text).then((r) => { if (!off) setResult(r); }, (e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [editor, range]);

  function use() {
    const parts = result.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    const content = parts.length === 1
      ? { type: 'text', text: parts[0] }
      : parts.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] }));
    editor.chain().focus().insertContentAt(range, content).run();
    onClose();
  }

  return (
    <div className="w-72 max-w-[85vw] rounded-lg border border-slate-200 bg-white p-2.5 text-left shadow-xl">
      <p className="mb-1.5 text-[11px] font-bold text-slate-400">✨ Improve writing</p>
      {!result && !error && <p className="py-3 text-xs text-slate-500">Writing a better version…</p>}
      {error && <p className="py-2 text-xs font-semibold text-red-600">{error}</p>}
      {result && <p className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-800">{result}</p>}
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onMouseDown={(e) => { e.preventDefault(); onClose(); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600">Cancel</button>
        {result && <button type="button" onMouseDown={(e) => { e.preventDefault(); use(); }} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Use this</button>}
      </div>
    </div>
  );
}
