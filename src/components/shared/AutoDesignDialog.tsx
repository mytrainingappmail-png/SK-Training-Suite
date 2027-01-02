// "✨ Design this page": shows how the page would look first; nothing changes until "Use this design". Undo brings it back.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { DOMSerializer, Fragment, type Node as PMNode } from '@tiptap/pm/model';
import { showHtml } from '../../utils/showHtml';
import { buildDesign, changesSomething, checkRoles, piecesOf, rolesByRules, type Role } from './autoDesign';
import { callImproveWriting } from './ImproveWriting';
import { pageStyle, type PageLook } from './textStyling';

const LINES_PER_CALL = 60;
const LETTERS_PER_LINE = 300;

/** What kind of line each one is, asked from the AI in parts. */
async function rolesByAi(lines: string[]): Promise<Role[]> {
  const out: Role[] = [];
  for (let at = 0; at < lines.length; at += LINES_PER_CALL) {
    const part = lines.slice(at, at + LINES_PER_CALL);
    const answer = await callImproveWriting<{ roles?: unknown[] }>({ mode: 'design', lines: part.map((l) => l.slice(0, LETTERS_PER_LINE)) });
    if (answer?.roles?.length !== part.length) throw new Error('The AI answer was not complete.');
    out.push(...checkRoles(part, answer.roles));
  }
  return out;
}

interface Result { nodes: PMNode[]; html: string; byAi: boolean }

export default function AutoDesignDialog({ editor, from, to, useAi, page, onClose }: {
  editor: Editor; from: number; to: number; useAi: boolean; page: PageLook; onClose: () => void;
}) {
  const [doc] = useState(() => editor.state.doc);
  const [result, setResult] = useState<Result | null>(null);
  const [nothing, setNothing] = useState(false);

  useEffect(() => {
    let off = false;
    const pieces = piecesOf(doc.slice(from, to).content);
    const texts = pieces.map((p) => p.text);
    (async () => {
      let roles = rolesByRules(texts);
      let byAi = false;
      const lines = texts.filter((t): t is string => t !== null);
      if (useAi && lines.length) {
        try {
          const answer = await rolesByAi(lines);
          let n = 0;
          roles = texts.map((t) => (t === null ? 'text' : answer[n++]));
          byAi = true;
        } catch { /* AI busy or not reachable: the simple rules still arrange the page */ }
      }
      if (off) return;
      if (!changesSomething(pieces, roles)) { setNothing(true); return; }
      const nodes = buildDesign(editor.schema, pieces, roles);
      const box = document.createElement('div');
      box.appendChild(DOMSerializer.fromSchema(editor.schema).serializeFragment(Fragment.from(nodes)));
      setResult({ nodes, html: box.innerHTML, byAi });
    })();
    return () => { off = true; };
  }, [editor, doc, from, to, useAi]);

  function use() {
    if (!result || editor.state.doc !== doc) { onClose(); return; }
    editor.view.dispatch(editor.state.tr.replaceWith(from, to, Fragment.from(result.nodes)).scrollIntoView());
    editor.view.focus();
    onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 p-3">
      <div role="dialog" aria-label="Design this page" className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-4 text-left shadow-2xl">
        <p className="text-sm font-bold text-slate-800">✨ Design this page</p>
        <p className="text-xs text-slate-500">Your words stay the same. Only headings, lists, boxes, steps and tables are arranged.</p>
        {!result && !nothing && <p className="py-6 text-center text-xs font-semibold text-indigo-600">Arranging your page…</p>}
        {nothing && <p className="py-6 text-center text-sm text-slate-500">There is nothing to arrange. Write or paste plain lines first - one point on each line.</p>}
        {result && (
          <>
            <p className="mt-2 text-[11px] font-semibold text-slate-400">{result.byAi ? 'Designed with AI' : 'Designed with simple rules'} · This is how it will look</p>
            <div className="my-2 min-h-0 flex-1 overflow-y-auto rounded-xl border border-slate-200 p-3">
              <div className="prose max-w-none text-sm" data-page-theme={page.theme || undefined} style={pageStyle(page)} dangerouslySetInnerHTML={{ __html: showHtml(result.html) }} />
            </div>
          </>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
          {result && <button type="button" onClick={use} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">Use this design</button>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
