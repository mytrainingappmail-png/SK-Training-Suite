// Employee: the small question after a part. Tap an option and see at once whether it was right. Nothing is marked or saved.

import { useState } from 'react';
import type { PartCheck } from '../../types/sectionParts';

export default function PartCheckCard({ check }: { check: PartCheck }) {
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked === check.answer;

  return (
    <section className="mt-4 rounded-2xl border-2 border-violet-200 bg-violet-50/60 p-4 sm:p-5">
      <p className="text-[11px] font-bold uppercase tracking-wide text-violet-600">Quick check · no marks</p>
      <p className="mt-1 text-base font-bold leading-snug text-slate-900">{check.question}</p>
      <div className="mt-3 space-y-2">
        {check.options.map((o, i) => {
          const tone = picked === null
            ? 'border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50'
            : i === check.answer
            ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
            : i === picked
            ? 'border-red-300 bg-red-50 text-red-800'
            : 'border-slate-200 bg-white text-slate-400';
          return (
            <button key={i} type="button" disabled={picked !== null} onClick={() => setPicked(i)} className={`flex w-full items-start gap-2 rounded-xl border-2 px-4 py-2.5 text-left text-sm font-semibold transition active:scale-[0.99] ${tone}`}>
              <span aria-hidden="true">{picked !== null && i === check.answer ? '✅' : picked === i ? '❌' : '○'}</span>
              <span className="min-w-0">{o}</span>
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className={`min-w-0 text-sm font-bold ${right ? 'text-emerald-700' : 'text-red-700'}`}>
            {right ? 'Correct! Well done.' : 'Not quite — the right answer is marked in green.'}
            {check.why && <span className="mt-0.5 block text-xs font-medium text-slate-600">{check.why}</span>}
          </p>
          {!right && <button type="button" onClick={() => setPicked(null)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Try again</button>}
        </div>
      )}
    </section>
  );
}
