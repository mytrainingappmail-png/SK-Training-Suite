// The bar above a long list (FAQ questions, test questions) that keeps the list closed until it is opened,
// so a chapter / card with many questions does not push the Save buttons far down the page.

import type { ReactNode } from 'react';

export default function CollapseHeader({ icon, title, detail, open, onToggle, extra }: {
  icon: string;
  title: string;
  /** e.g. "12 questions · 12 marks" */
  detail: string;
  open: boolean;
  onToggle: () => void;
  /** Shown on the right while the list is closed, e.g. an unsaved-changes note with a Save button. */
  extra?: ReactNode;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 ${open ? 'mb-3 border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span aria-hidden="true">{icon}</span>
        <span className="text-sm font-bold text-slate-800">{title}</span>
        <span className="truncate text-xs font-semibold text-slate-500">{detail}</span>
      </button>
      {!open && extra}
      <button type="button" onClick={onToggle} className={`rounded-lg px-3 py-1 text-xs font-semibold ${open ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
        {open ? 'Close ▴' : 'Open ▾'}
      </button>
    </div>
  );
}
