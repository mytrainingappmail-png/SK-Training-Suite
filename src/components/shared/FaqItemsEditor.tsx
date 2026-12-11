// All the questions & answers of an FAQ section on one screen — same look as TestQuestionsEditor:
// numbered cards, a bar that stays at the bottom with "+ Add Question" and the save buttons
// (passed in as `footer`, because an FAQ is saved together with its section).

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CollapseHeader from './CollapseHeader';
import { csvToFaqItems, downloadTextFile, faqItemsToCsv, sampleFaqCsv } from './faqCsv';

interface FaqItem { question: string; answer: string }

const INPUT = 'w-full rounded-lg bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/40';

export default function FaqItemsEditor({ items, onChange, footer, bulk = false, csvName = 'faq', collapsible = false, defaultOpen = false }: {
  items: FaqItem[]; onChange: (next: FaqItem[]) => void; footer?: ReactNode;
  /** Show Download Sample CSV / Bulk Upload CSV / Export CSV above the questions. */
  bulk?: boolean; csvName?: string;
  /** Keep the questions closed behind an Open bar (the list stays loaded, so nothing typed is lost when it is closed). */
  collapsible?: boolean;
  /** With collapsible: start open. */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  const fileRef = useRef<HTMLInputElement>(null);
  const [csvNote, setCsvNote] = useState('');
  async function importCsv(file: File) {
    try {
      const list = csvToFaqItems(await file.text());
      if (list.length === 0) { setCsvNote('No valid rows found in that CSV - the first column is the question, the second the answer.'); return; }
      onChange([...items, ...list]);
      setCsvNote(`Added ${list.length} question${list.length === 1 ? '' : 's'} - read them, then press Save.`);
    } catch (e) {
      setCsvNote(e instanceof Error ? e.message : 'Could not read that CSV.');
    }
  }
  const set = (i: number, patch: Partial<FaqItem>) => onChange(items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  return (
    <div>
      {collapsible && (
        <CollapseHeader
          icon="❓" title="FAQ questions"
          detail={`${items.length} question${items.length === 1 ? '' : 's'}`}
          open={open} onToggle={() => setOpen((o) => !o)}
        />
      )}
      <div className={open ? '' : 'hidden'}>
      {bulk && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" onClick={() => downloadTextFile(sampleFaqCsv(), `${csvName}-sample.csv`)} className="text-xs font-semibold text-slate-500 hover:underline">Download Sample CSV</button>
          <button type="button" onClick={() => fileRef.current?.click()} className="text-xs font-semibold text-indigo-600 hover:underline">Bulk Upload CSV</button>
          {items.length > 0 && <button type="button" onClick={() => downloadTextFile(faqItemsToCsv(items), `${csvName}.csv`)} className="text-xs font-semibold text-slate-500 hover:underline">Export CSV</button>}
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importCsv(f); }} />
          {csvNote && <span className="text-xs text-emerald-700">{csvNote}</span>}
        </div>
      )}
      <div className="space-y-4">
        {items.length === 0 && <p className="text-xs text-slate-400">No questions yet — add one below, or bulk upload a CSV.</p>}
        {items.map((item, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-700">Q{i + 1}</p>
              <button type="button" onClick={() => onChange(items.filter((_, idx) => idx !== i))} className="text-xs font-semibold text-red-500 hover:underline">Delete</button>
            </div>
            <textarea
              value={item.question} rows={2} placeholder="Type the question"
              onChange={(e) => set(i, { question: e.target.value })}
              className={`${INPUT} mb-2`}
            />
            <textarea
              value={item.answer} rows={3} placeholder="Type the answer"
              onChange={(e) => set(i, { answer: e.target.value })}
              className={INPUT}
            />
          </div>
        ))}
      </div>
      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <button type="button" onClick={() => onChange([...items, { question: '', answer: '' }])} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          + Add Question
        </button>
        <div className="flex items-center gap-2">{footer}</div>
      </div>
      </div>
      {/* closed: the save buttons stay reachable */}
      {!open && footer && <div className="mt-3 flex flex-wrap items-center justify-end gap-2">{footer}</div>}
    </div>
  );
}
