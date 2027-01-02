// The colour, glitter and page panels shared by every writing box in the app.
// Buttons act on mouse-down and keep the text selection where it is.

import { useState } from 'react';
import { GLITTERS, GOLD, GOLD_SHINE, NO_PAGE, PAGE_BORDERS, PAGE_COLORS, type PageLook } from './textStyling';

const RECENT_KEY = 'rte-recent-colours';

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6) : [];
  } catch {
    return [];
  }
}

function remember(color: string): string[] {
  const list = [color, ...readRecent().filter((c) => c !== color)].slice(0, 6);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* private window: just not remembered */ }
  return list;
}

const keep = (run: () => void) => (e: React.MouseEvent) => { e.preventDefault(); run(); };

function Swatch({ color, title, onPick }: { color: string; title?: string; onPick: () => void }) {
  return <button type="button" title={title ?? color} aria-label={title ?? color} onMouseDown={keep(onPick)} style={{ backgroundColor: color, backgroundImage: title === 'Gold' ? GOLD_SHINE : undefined }} className="h-6 w-6 flex-shrink-0 rounded-full border border-slate-300 transition hover:scale-110" />;
}

/** "Your colour": any colour from the computer's picker, plus the last ones used. */
function OwnColor({ label, onPick, onBeforePick }: { label: string; onPick: (c: string) => void; onBeforePick?: () => void }) {
  const [recent, setRecent] = useState(readRecent);
  const [value, setValue] = useState(() => recent[0] ?? '#2563eb');
  return (
    <div className="mt-2 border-t border-slate-100 pt-2">
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          aria-label={label}
          onMouseDown={onBeforePick}
          onChange={(e) => { setValue(e.target.value); onPick(e.target.value); }}
          onBlur={() => setRecent(remember(value))}
          className="h-7 w-10 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
        />
        <button type="button" onMouseDown={keep(() => { onPick(value); setRecent(remember(value)); })} className="rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
          Use my colour
        </button>
      </div>
      {recent.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400">Recent</span>
          {recent.map((c) => <Swatch key={c} color={c} onPick={() => onPick(c)} />)}
        </div>
      )}
    </div>
  );
}

export function ColorPanel({ kind, colors, onPick, onGlitter, onClear, onBeforePick }: {
  kind: 'text' | 'highlight';
  colors: string[];
  onPick: (color: string) => void;
  onGlitter: (id: string) => void;
  onClear: () => void;
  onBeforePick?: () => void;
}) {
  const gold = kind === 'text' ? '#B8860B' : GOLD;
  return (
    <div className="w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-3 text-left shadow-xl">
      <div className="grid grid-cols-6 gap-1.5">
        <Swatch color={gold} title="Gold" onPick={() => onPick(gold)} />
        {colors.map((c) => <Swatch key={c} color={c} onPick={() => onPick(c)} />)}
      </div>
      <div className="mt-2 border-t border-slate-100 pt-2">
        <p className="mb-1.5 text-[11px] font-semibold text-slate-400">✨ {kind === 'text' ? 'Glitter text' : 'Glitter highlight'}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {GLITTERS.map((g) => (
            <button key={g.id} type="button" onMouseDown={keep(() => onGlitter(g.id))} className="rounded-md border border-slate-200 px-1 py-1 text-[11px] font-bold hover:bg-slate-50">
              {kind === 'text'
                ? <span data-glitter={g.id} style={{ color: g.solid }}>{g.label}</span>
                : <mark data-glitter-mark={g.id} style={{ backgroundColor: g.soft }} className="rounded px-1">{g.label}</mark>}
            </button>
          ))}
        </div>
      </div>
      <OwnColor label={kind === 'text' ? 'My text colour' : 'My highlight colour'} onPick={onPick} onBeforePick={onBeforePick} />
      <button type="button" onMouseDown={keep(onClear)} className="mt-2 w-full rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">
        {kind === 'text' ? 'Default colour' : 'Remove highlight'}
      </button>
    </div>
  );
}

export function PagePanel({ look, onChange }: { look: PageLook; onChange: (look: PageLook) => void }) {
  return (
    <div className="w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-3 text-left shadow-xl">
      <p className="mb-1.5 text-xs font-semibold text-slate-400">Page colour</p>
      <div className="flex flex-wrap gap-1.5">
        {PAGE_COLORS.map((c) => <Swatch key={c} color={c} onPick={() => onChange({ ...look, color: c })} />)}
        <button type="button" title="No page colour" aria-label="No page colour" onMouseDown={keep(() => onChange({ ...look, color: '' }))} className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 text-xs text-slate-500">✕</button>
      </div>
      <OwnColor label="My page colour" onPick={(c) => onChange({ ...look, color: c })} />
      <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-400">Page border</p>
      <div className="grid grid-cols-3 gap-1.5">
        {PAGE_BORDERS.map((b) => (
          <button key={b.id} type="button" aria-pressed={look.border === b.id} onMouseDown={keep(() => onChange({ ...look, border: b.id }))} className={`rounded-md border px-1 py-1.5 text-[11px] font-semibold ${look.border === b.id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-indigo-50'}`}>
            {b.label}
          </button>
        ))}
      </div>
      {look.border !== 'none' && (
        <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
          <input type="color" aria-label="Border colour" value={look.borderColor || PAGE_BORDERS.find((b) => b.id === look.border)?.color || '#334155'} onChange={(e) => onChange({ ...look, borderColor: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
          Border colour
        </label>
      )}
      <button type="button" onMouseDown={keep(() => onChange({ ...NO_PAGE, theme: look.theme }))} className="mt-2 w-full rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">Remove page style</button>
    </div>
  );
}
