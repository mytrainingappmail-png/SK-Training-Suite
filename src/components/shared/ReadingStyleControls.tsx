// The "Aa Reading style" button: bigger or smaller letters and the colour of the page. The choice follows the reader to
// every lesson and script on this phone or computer.

import { useState } from 'react';
import { PAPERS, TEXT_SIZES, setReadingStyle, stepSize, useReadingStyle } from '../../utils/readingStyle';

const SWATCH = { white: 'bg-white text-slate-800', cream: 'bg-[#fbf1dc] text-[#5b4630]', night: 'bg-slate-900 text-slate-100' };

export function ReadingStyleButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 active:scale-95"
    >
      <span className="font-serif text-sm leading-none">Aa</span> Reading style
    </button>
  );
}

export function ReadingStylePanel() {
  const style = useReadingStyle();
  const round = 'flex h-9 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40';
  return (
    <div data-reading-panel className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-xs text-slate-700">
      <span className="flex items-center gap-1.5">
        <span className="font-semibold">Text size</span>
        <button type="button" aria-label="Smaller text" disabled={style.size <= TEXT_SIZES[0]} onClick={() => setReadingStyle({ size: stepSize(style.size, -1) })} className={`${round} text-xs`}>A−</button>
        <span className="w-11 text-center tabular-nums">{Math.round(style.size * 100)}%</span>
        <button type="button" aria-label="Bigger text" disabled={style.size >= TEXT_SIZES[TEXT_SIZES.length - 1]} onClick={() => setReadingStyle({ size: stepSize(style.size, 1) })} className={`${round} text-base`}>A+</button>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="font-semibold">Page</span>
        {PAPERS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={style.paper === p.id}
            onClick={() => setReadingStyle({ paper: p.id })}
            className={`h-9 rounded-lg px-3 font-semibold ${SWATCH[p.id]} ${style.paper === p.id ? 'ring-2 ring-emerald-500 ring-offset-1' : 'border border-slate-300'}`}
          >
            {p.label}
          </button>
        ))}
      </span>
    </div>
  );
}

export function useReadingPanel() {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((o) => !o) };
}
