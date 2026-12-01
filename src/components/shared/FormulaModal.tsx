// "Formula" window of the rich-text editor: type or paste LaTeX (what a formula editor gives), see the formula drawn live, insert it.

import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderLatex } from '../../utils/mathRender';

const TEMPLATES: { label: string; latex: string }[] = [
  { label: 'ROI', latex: 'ROI = \\frac{\\text{Net Profit}}{\\text{Total Investment}} \\times 100' },
  { label: 'CAGR', latex: 'CAGR = \\left(\\frac{FV}{PV}\\right)^{1/n} - 1' },
  { label: 'EMI', latex: 'EMI = \\frac{P \\times r \\times (1+r)^n}{(1+r)^n - 1}' },
  { label: 'Simple interest', latex: 'SI = \\frac{P \\times R \\times T}{100}' },
  { label: 'Rental yield', latex: '\\text{Rental Yield} = \\frac{\\text{Annual Rent}}{\\text{Property Value}} \\times 100' },
  { label: 'Price per sq ft', latex: '\\text{Price per sq ft} = \\frac{\\text{Total Price}}{\\text{Area (sq ft)}}' },
  { label: 'Percentage', latex: '\\text{Percentage} = \\frac{\\text{Part}}{\\text{Whole}} \\times 100' },
  { label: 'Brokerage', latex: '\\text{Brokerage} = \\text{Deal Value} \\times \\frac{\\text{Rate}}{100}' },
];

export default function FormulaModal({ initialLatex, initialDisplay, editing, onSave, onRemove, onClose }: {
  initialLatex: string;
  initialDisplay: boolean;
  editing: boolean;
  onSave: (latex: string, display: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [latex, setLatex] = useState(initialLatex);
  const [display, setDisplay] = useState(initialDisplay);
  const html = useMemo(() => (latex.trim() ? renderLatex(latex.trim(), true) : ''), [latex]);

  // KaTeX does not throw for a broken formula - it draws the broken part in red (class katex-error), which is how we notice
  const broken = useMemo(() => /katex-error/.test(html), [html]);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">∑ Formula</h3>
            <p className="text-xs text-slate-500">
              Type or paste the formula code here (for example <code className="rounded bg-slate-100 px-1">\frac{'{FV}{PV}'}</code>) or pick a ready-made one. A formula copied from another page or document can also be pasted straight into the text — no need to open this window.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">✕</button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="self-center text-xs font-semibold text-slate-500">Ready-made:</span>
          {TEMPLATES.map((t) => (
            <button key={t.label} type="button" onClick={() => setLatex(t.latex)} className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
              {t.label}
            </button>
          ))}
        </div>

        <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-slate-500">Formula code</label>
        <textarea
          value={latex}
          onChange={(e) => setLatex(e.target.value)}
          rows={3}
          autoFocus
          spellCheck={false}
          placeholder="CAGR = \left(\frac{FV}{PV}\right)^{1/n} - 1"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-sm text-slate-900 outline-none focus:border-indigo-500"
        />

        <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-slate-500">How it will look</label>
        <div className="mt-1 min-h-[88px] overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 text-center">
          {html ? <span dangerouslySetInnerHTML={{ __html: html }} /> : <span className="text-sm text-slate-400">Your formula appears here.</span>}
        </div>
        {broken && <p className="mt-1 text-xs text-red-600">Part of this code is not a valid formula (shown in red). Check the brackets and the backslashes.</p>}

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={display} onChange={(e) => setDisplay(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
          Show it big, in the middle of its own line (untick to keep it inside the sentence)
        </label>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            {editing && <button type="button" onClick={onRemove} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">🗑 Remove formula</button>}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
            <button
              type="button"
              disabled={!latex.trim()}
              onClick={() => onSave(latex.trim(), display)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {editing ? 'Update formula' : 'Insert formula'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
