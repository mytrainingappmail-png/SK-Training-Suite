// Three helpers for making training pages more lively: "Wrong vs Right" box (everyone), and the AI "Make it a situation" and
// "Objection cards" panels (platform owner). Each AI panel shows its answer first; nothing changes until "Insert".

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { callImproveWriting } from './ImproveWriting';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const RED = '#FEE2E2';
const GREEN = '#DCFCE7';

/** Two-column table: what NOT to say (red) and what to say instead (green). Plain editor table, so it stays editable. */
export function wrongRightHtml(): string {
  const head = (label: string, bg: string) => `<th style="background-color: ${bg}"><p><strong>${label}</strong></p></th>`;
  const cell = (text: string, bg: string) => `<td style="background-color: ${bg}"><p>${text}</p></td>`;
  const rows = [
    ['Write what NOT to say here', 'Write what to say instead here'],
    ['', ''],
  ];
  return `<table class="rt-table-bordered-grid"><tbody><tr>${head('❌ Don’t say / don’t do', RED)}${head('✅ Say this / do this', GREEN)}</tr>`
    + rows.map(([a, b]) => `<tr>${cell(a, RED)}${cell(b, GREEN)}</tr>`).join('') + '</tbody></table><p></p>';
}

// where new material goes: right after the top-level block the cursor or selection ends in
function insertAfterSelection(editor: Editor, html: string) {
  const { $to } = editor.state.selection;
  const pos = $to.depth >= 1 ? $to.after(1) : editor.state.doc.content.size;
  editor.chain().focus().insertContentAt(pos, html).run();
}

function Shell({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 p-3">
      <div role="dialog" aria-label={title} className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white p-4 text-left shadow-2xl">
        <p className="text-sm font-bold text-slate-800">{title}</p>
        <div className="my-2 min-h-0 flex-1 overflow-y-auto">{children}</div>
        <div className="flex justify-end gap-2">{footer}</div>
        <button type="button" onClick={onClose} className="sr-only">Close</button>
      </div>
    </div>,
    document.body,
  );
}

const cancelBtn = (onClose: () => void) => (
  <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600">Cancel</button>
);

/** "Make it a situation": turns the selected teaching text into a short conversation, placed below it in an Example box. */
export function StoryPanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [range] = useState(() => ({ from: editor.state.selection.from, to: editor.state.selection.to }));
  const [story, setStory] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    const text = editor.state.doc.textBetween(range.from, range.to, '\n\n').trim();
    callImproveWriting<{ text?: string } | null>({ text, mode: 'story' })
      .then((r) => { if (off) return; if (r?.text) setStory(r.text); else setError('The AI gave no answer. Please try again.'); },
        (e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [editor, range]);

  function insert() {
    const lines = story.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const html = `<div data-callout="example">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`;
    editor.commands.setTextSelection(range);
    insertAfterSelection(editor, html);
    onClose();
  }

  return (
    <Shell title="🎭 Make it a real situation" onClose={onClose}
      footer={<>{cancelBtn(onClose)}{story && <button type="button" onClick={insert} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Insert below</button>}</>}>
      {!story && !error && <p className="py-3 text-xs font-semibold text-indigo-600">Writing a situation from your text…</p>}
      {error && <p className="py-2 text-xs font-semibold text-red-600">{error}</p>}
      {story && <div className="space-y-2">{story.split(/\n+/).filter(Boolean).map((l, i) => <p key={i} className="rounded-lg bg-blue-50 p-2 text-sm text-slate-800">{l}</p>)}</div>}
      {story && <p className="mt-2 text-[11px] text-slate-400">Your own text stays as it is. The situation is added below it in an Example box, which you can edit.</p>}
    </Shell>
  );
}

interface Cards { pitch: string; cards: { client: string; answer: string }[] }

/** "Objection cards": reads the selected text (or the whole page) and makes a 30-second pitch plus customer objections with answers. */
export function ObjectionCardsPanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [data, setData] = useState<Cards | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    const { from, to, empty } = editor.state.selection;
    const text = (empty ? editor.getText({ blockSeparator: '\n\n' }) : editor.state.doc.textBetween(from, to, '\n\n')).trim().slice(0, 6000);
    callImproveWriting<Cards | null>({ text, mode: 'objections' })
      .then((r) => { if (!off) { if (r?.cards?.length) setData(r); else setError('The AI gave no answer. Please try again.'); } },
        (e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [editor]);

  function insert() {
    if (!data) return;
    const rows = data.cards.map((c) => `<tr><td><p>${esc(c.client)}</p></td><td><p>${esc(c.answer)}</p></td></tr>`).join('');
    const html = `<h3>30-second pitch</h3><div data-callout="remember"><p>${esc(data.pitch)}</p></div>`
      + `<h3>Customer objections and your answers</h3><table class="rt-table-bordered-grid"><tbody><tr><th><p>Customer says</p></th><th><p>You answer</p></th></tr>${rows}</tbody></table><p></p>`;
    insertAfterSelection(editor, html);
    onClose();
  }

  return (
    <Shell title="🗣 Objection cards and 30-second pitch" onClose={onClose}
      footer={<>{cancelBtn(onClose)}{data && <button type="button" onClick={insert} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Insert on page</button>}</>}>
      {!data && !error && <p className="py-3 text-xs font-semibold text-indigo-600">Reading the page and preparing cards…</p>}
      {error && <p className="py-2 text-xs font-semibold text-red-600">{error}</p>}
      {data && (
        <div className="space-y-2">
          <p className="rounded-lg bg-amber-50 p-2 text-sm text-slate-800"><strong>30-second pitch:</strong> {data.pitch}</p>
          {data.cards.map((c, i) => (
            <div key={i} className="rounded-lg bg-slate-50 p-2 text-sm text-slate-800">
              <p><strong>Customer:</strong> {c.client}</p>
              <p className="mt-1"><strong>You:</strong> {c.answer}</p>
            </div>
          ))}
          <p className="text-[11px] text-slate-400">Please read the answers and correct anything that is not true for this project before you save.</p>
        </div>
      )}
    </Shell>
  );
}

// ── Ready-made colourful blocks (the "🎨 Blocks" menu). Plain editor tables, so every word and colour stays editable. ──
const cellOf = (tag: 'td' | 'th', inner: string, bg: string) => `<${tag} style="background-color: ${bg}">${inner}</${tag}>`;
const table = (rows: string) => `<table class="rt-table-bordered-grid"><tbody>${rows}</tbody></table><p></p>`;
const centre = (inner: string) => `<p style="text-align: center">${inner}</p>`;

const STEP_COLORS = ['#FEF3C7', '#DCFCE7', '#DBEAFE', '#FCE7F3'];
const stepsHtml = () => table([1, 2, 3, 4].map((n) =>
  `<tr>${cellOf('td', centre(`<strong>Step ${n}</strong>`), STEP_COLORS[n - 1])}${cellOf('td', `<p>Write step ${n} here</p>`, '#FFFFFF')}</tr>`).join(''));

const prosConsHtml = () => table(
  `<tr>${cellOf('th', '<p><strong>👍 Good side</strong></p>', GREEN)}${cellOf('th', '<p><strong>👎 Watch out</strong></p>', RED)}</tr>`
  + `<tr>${cellOf('td', '<p>Write a good point here</p>', '#F0FDF4')}${cellOf('td', '<p>Write a risk or weak point here</p>', '#FEF2F2')}</tr>`
  + `<tr>${cellOf('td', '<p></p>', '#F0FDF4')}${cellOf('td', '<p></p>', '#FEF2F2')}</tr>`);

const beforeAfterHtml = () => table(
  `<tr>${cellOf('th', '<p><strong>⏮ Before</strong></p>', '#E2E8F0')}${cellOf('th', '<p><strong>⏭ After</strong></p>', '#DBEAFE')}</tr>`
  + `<tr>${cellOf('td', '<p>How it was before</p>', '#F8FAFC')}${cellOf('td', '<p>How it is after</p>', '#EFF6FF')}</tr>`);

const bigNumbersHtml = () => table(`<tr>${[['#FEF3C7', '50 L'], ['#DCFCE7', '3 BHK'], ['#DBEAFE', '2026']]
  .map(([bg, n]) => cellOf('td', `<p style="text-align: center"><span style="font-size: 36px"><strong>${n}</strong></span></p><p style="text-align: center">What this number means</p>`, bg)).join('')}</tr>`);

export const BLOCK_CHOICES: { id: string; label: string; html: () => string }[] = [
  { id: 'steps', label: '🪜 Steps (1-2-3-4)', html: stepsHtml },
  { id: 'proscons', label: '👍👎 Good side / Watch out', html: prosConsHtml },
  { id: 'beforeafter', label: '⏮⏭ Before / After', html: beforeAfterHtml },
  { id: 'numbers', label: '📊 Big number cards', html: bigNumbersHtml },
];
