// Helpers for making training pages more lively: "Wrong vs Right" box and colourful blocks (everyone), and the AI "Make it a situation" panel (platform owner). Each AI panel shows its answer first; nothing changes until "Insert".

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

// designed pieces a page can open and close with: a title banner, a takeaway card, a quote and customer profile cards
const bannerHtml = () => '<div data-callout="banner" data-look="solid" data-color="#1E3A8A"><h2 style="text-align: center"><span style="color: #FCD34D">Your title here</span></h2><p style="text-align: center">One line about what this lesson gives the reader</p></div><p></p>';
const takeawayHtml = () => '<div data-callout="takeaway" data-look="band" data-color="#0F766E" data-title="✅ Key takeaways"><ul><li><p>First thing to remember</p></li><li><p>Second thing to remember</p></li><li><p>Third thing to remember</p></li></ul></div><p></p>';
const quoteHtml = () => '<div data-callout="bigquote" data-look="card" data-color="#B8860B"><p style="text-align: center"><span style="font-size: 22px"><em>“Write a line worth remembering”</em></span></p><p style="text-align: center">— Who said it</p></div><p></p>';
const profilesHtml = () => table(`<tr>${[['#DBEAFE', '👫', 'Young couple', 'First home'], ['#DCFCE7', '👨‍👩‍👧', 'Growing family', 'Upgrade to a bigger home'], ['#FEF3C7', '💼', 'Investor', 'Rental and growth']]
  .map(([bg, icon, name, need]) => cellOf('td', `<p style="text-align: center"><span style="font-size: 32px">${icon}</span></p><p style="text-align: center"><strong>${name}</strong></p><p style="text-align: center">${need}</p>`, bg)).join('')}</tr>`);

export const BLOCK_CHOICES: { id: string; label: string; html: () => string }[] = [
  { id: 'banner', label: '🏅 Title banner', html: bannerHtml },
  { id: 'takeaway', label: '✅ Key takeaways card', html: takeawayHtml },
  { id: 'quote', label: '💬 Big quote card', html: quoteHtml },
  { id: 'profiles', label: '👥 Customer profile cards', html: profilesHtml },
  { id: 'steps', label: '🪜 Steps (1-2-3-4)', html: stepsHtml },
  { id: 'proscons', label: '👍👎 Good side / Watch out', html: prosConsHtml },
  { id: 'beforeafter', label: '⏮⏭ Before / After', html: beforeAfterHtml },
  { id: 'numbers', label: '📊 Big number cards', html: bigNumbersHtml },
];

interface PictureWords { title: string; kind: 'steps' | 'list' | 'text'; items: string[] }

/** "Read the words in this picture": the AI reads the text inside the picture and it is added below as real, readable text
 *  (so Listen, the video and Hinglish can use it). Shows the answer first; nothing changes until "Insert below". */
export function PictureWordsPanel({ editor, src, onClose }: { editor: Editor; src: string; onClose: () => void }) {
  const [at] = useState(() => editor.state.selection.to);
  const [data, setData] = useState<PictureWords | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let off = false;
    const body = src.startsWith('data:') ? { imageData: src } : { imageUrl: src };
    if (src.length > 7_000_000) { setError('This picture is too big to read. Make it smaller first.'); return undefined; }
    callImproveWriting<PictureWords | null>({ mode: 'image', ...body })
      .then((r) => { if (!off) { if (r?.items?.length) setData(r); else setError('The AI gave no answer. Please try again.'); } },
        (e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [src]);

  function insert() {
    if (!data) return;
    const head = data.title ? `<h3>${esc(data.title)}</h3>` : '';
    const body = data.kind === 'steps' ? `<ol>${data.items.map((i) => `<li><p>${esc(i)}</p></li>`).join('')}</ol>`
      : data.kind === 'list' ? `<ul>${data.items.map((i) => `<li><p>${esc(i)}</p></li>`).join('')}</ul>`
        : data.items.map((i) => `<p>${esc(i)}</p>`).join('');
    editor.chain().focus().insertContentAt(at, head + body).run();
    onClose();
  }

  return (
    <Shell title="📖 Words in this picture" onClose={onClose}
      footer={<>{cancelBtn(onClose)}{data && <button type="button" onClick={insert} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">Insert below picture</button>}</>}>
      {!data && !error && <p className="py-3 text-xs font-semibold text-indigo-600">Reading the picture…</p>}
      {error && <p className="py-2 text-xs font-semibold text-red-600">{error}</p>}
      {data && (
        <div className="space-y-2">
          {data.title && <p className="text-sm font-bold text-slate-800">{data.title}</p>}
          {data.items.map((t, i) => (
            <p key={i} className="flex gap-2 rounded-lg bg-slate-50 p-2 text-sm text-slate-800">
              {data.kind === 'steps' && <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</span>}
              <span>{t}</span>
            </p>
          ))}
          <p className="text-[11px] text-slate-400">Compare with the picture and correct any word before you save. The words are added as normal text below the picture, so Listen, Watch as video and Hinglish can use them.</p>
        </div>
      )}
    </Shell>
  );
}
