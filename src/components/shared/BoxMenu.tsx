// The toolbar's "Box" menu: pick a box; the platform owner can also change, hide and add boxes here.

import { useEffect, useState } from 'react';
import { BOX_NAME_MAX, loadBoxes, mergeBoxes, removeBox, saveBox, type BoxStyle } from '../../services/platformTexts/boxStyleService';
import { BOX_LOOKS, customBoxStyle, type BoxLook } from './textStyling';
import { BOX_ICONS, splitIcon, withIcon } from './boxIcons';

const COLORS = ['#1E3A8A', '#2563EB', '#0F766E', '#059669', '#B8860B', '#D97706', '#DC2626', '#DB2777', '#7C3AED', '#1E293B'];

// the style text saved on a page, as React wants it (only for the small previews here)
const previewStyle = (look: BoxLook, color: string) => Object.fromEntries(customBoxStyle(look, color).split(';').filter(Boolean).map((rule) => {
  const at = rule.indexOf(':');
  const key = rule.slice(0, at);
  return [key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), rule.slice(at + 1)];
})) as React.CSSProperties;

function Preview({ box, onPick }: { box: BoxStyle; onPick: () => void }) {
  const style = { ...previewStyle(box.look, box.color), margin: 0, padding: '6px 10px', boxShadow: 'none' };
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onPick} style={style} className="mb-1 block w-full text-left text-xs font-semibold">{box.label}</button>
  );
}

function IconPicker({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const cell = (on: boolean) => `h-7 rounded-md border text-base leading-none ${on ? 'border-indigo-600 bg-indigo-100' : 'border-slate-200 bg-white hover:bg-indigo-50'}`;
  return (
    <div data-icon-picker>
      <button type="button" aria-pressed={!value} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick('')} className={`${cell(!value)} px-2 !text-[11px] font-semibold text-slate-500`}>No icon</button>
      {BOX_ICONS.map(([group, icons]) => (
        <div key={group} className="mt-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group}</p>
          <div className="grid grid-cols-7 gap-1">
            {icons.map((icon) => <button key={icon} type="button" aria-label={`Icon ${icon}`} aria-pressed={value === icon} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(icon)} className={cell(value === icon)}>{icon}</button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BoxMenu({ isOwner, inBox, title, onPick, onIcon, onRemove }: { isOwner: boolean; inBox: boolean; title: string; onPick: (box: BoxStyle) => void; onIcon: (icon: string) => void; onRemove: () => void }) {
  const [boxes, setBoxes] = useState<BoxStyle[]>(() => mergeBoxes([]));
  const [manage, setManage] = useState(false);
  const [draft, setDraft] = useState<BoxStyle | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [icons, setIcons] = useState(false); // the icons for the box the cursor is in

  useEffect(() => {
    let off = false;
    void loadBoxes().then((b) => { if (!off) setBoxes(b); });
    return () => { off = true; };
  }, []);

  async function change(job: () => Promise<void>) {
    setBusy(true);
    setProblem('');
    try {
      await job();
      setBoxes(await loadBoxes());
      setDraft(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Not saved. Please try again.');
    }
    setBusy(false);
  }

  const small = 'rounded-md border border-slate-200 px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50';
  const field = 'mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-800';

  return (
    <div className="absolute left-0 top-full z-20 mt-1 max-h-[65vh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 text-left shadow-xl">
      {!manage && inBox && (
        <div className="mb-1.5 border-b border-slate-100 pb-1.5">
          <button type="button" aria-expanded={icons} onMouseDown={(e) => e.preventDefault()} onClick={() => setIcons(!icons)} className="block w-full rounded bg-indigo-50 px-2 py-1.5 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-100">{splitIcon(title).icon || '🙂'} Change the icon of this box {icons ? '▴' : '▾'}</button>
          {icons && <div className="mt-1"><IconPicker value={splitIcon(title).icon} onPick={onIcon} /></div>}
        </div>
      )}
      {!manage && boxes.filter((b) => !b.hidden).map((b) => <Preview key={b.id} box={b} onPick={() => onPick(b)} />)}
      {!manage && inBox && <button type="button" onClick={onRemove} className="block w-full rounded px-2 py-1.5 text-left text-xs font-semibold text-slate-500 hover:bg-slate-100">Remove box</button>}

      {manage && !draft && boxes.map((b) => (
        <div key={b.id} className="mb-1.5 border-b border-slate-100 pb-1.5">
          <p className={`text-xs font-semibold ${b.hidden ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />{b.label}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <button type="button" disabled={busy} className={small} onClick={() => setDraft({ ...b, custom: true })}>Edit</button>
            <button type="button" disabled={busy} className={small} onClick={() => void change(() => saveBox({ ...b, hidden: !b.hidden }))}>{b.hidden ? 'Show' : 'Hide'}</button>
            {(!b.builtin || b.custom) && (
              <button type="button" disabled={busy} className={small} onClick={() => { if (window.confirm(b.builtin ? `Bring "${b.label}" back to how it came?` : `Delete the box "${b.label}"? Pages that already use it keep their look.`)) void change(() => removeBox(b.id)); }}>
                {b.builtin ? 'Reset' : 'Delete'}
              </button>
            )}
          </div>
        </div>
      ))}

      {draft && (
        <div className="space-y-2">
          <label className="block text-[11px] font-semibold text-slate-500">Name on the box
            <input value={draft.label} maxLength={BOX_NAME_MAX} onChange={(e) => setDraft({ ...draft, label: e.target.value })} className={field} placeholder="e.g. Winning line" />
          </label>
          <div>
            <span className="text-[11px] font-semibold text-slate-500">Icon</span>
            <div className="mt-1 max-h-44 overflow-y-auto"><IconPicker value={splitIcon(draft.label).icon} onPick={(icon) => setDraft({ ...draft, label: withIcon(draft.label, icon) })} /></div>
          </div>
          <label className="block text-[11px] font-semibold text-slate-500">Design
            <select value={draft.look} onChange={(e) => setDraft({ ...draft, look: e.target.value as BoxLook })} className={field}>
              {BOX_LOOKS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <div>
            <span className="text-[11px] font-semibold text-slate-500">Colour</span>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {COLORS.map((c) => <button key={c} type="button" aria-label={`Box colour ${c}`} onClick={() => setDraft({ ...draft, color: c })} style={{ background: c }} className={`h-5 w-5 rounded-full border-2 ${draft.color === c ? 'border-slate-800' : 'border-transparent'}`} />)}
              <input type="color" aria-label="Any box colour" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-200" />
            </div>
          </div>
          <div style={{ ...previewStyle(draft.look, draft.color), margin: 0 }} className="text-xs"><p className="font-bold">{draft.label || 'Box name'}</p><p>Your words go here.</p></div>
          <div className="flex gap-1.5">
            <button type="button" disabled={busy || !splitIcon(draft.label).name.trim()} onClick={() => void change(() => saveBox(draft))} className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Save box</button>
            <button type="button" className={small} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}

      {isOwner && !draft && (
        <div className="mt-1 flex flex-wrap gap-1 border-t border-slate-100 pt-1.5">
          {manage && <button type="button" className={small} onClick={() => setDraft({ id: `my-${Date.now().toString(36)}`, label: '', look: 'card', color: COLORS[0], builtin: false, custom: true, hidden: false })}>+ Add a new box</button>}
          <button type="button" className={small} onClick={() => setManage(!manage)}>{manage ? '← Back' : '✏️ Change / add boxes'}</button>
        </div>
      )}
      {problem && <p className="mt-1 text-[11px] font-semibold text-red-600">{problem}</p>}
    </div>
  );
}
