// Owner-only strip above the chapters on the course edit page: border thickness + colour of the dark chapter box,
// one setting for every company. (Render it with key={`${box.width}-${box.color}`} so it starts from the saved values.)

import { useState } from 'react';
import { MAX_WIDTH, chapterBoxStyle, cleanColor, cleanWidth } from './chapterBox';
import type { ChapterBox } from './chapterBox';

/** Owner-only strip above the chapters: border thickness + colour for every company's course editor. */
export default function ChapterBoxControl({ box, onSave }: { box: ChapterBox; onSave: (next: ChapterBox) => Promise<ChapterBox> }) {
  const [width, setWidth] = useState(String(box.width));
  const [color, setColor] = useState(box.color);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function save() {
    setBusy(true);
    setNote('');
    try {
      await onSave({ width: cleanWidth(width), color });
      setNote('Saved for every company');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  const changed = String(cleanWidth(width)) !== String(box.width) || cleanColor(color).toLowerCase() !== box.color.toLowerCase();

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
      <span className="font-bold">🎨 Chapter box (platform owner)</span>
      <label className="flex items-center gap-1.5">Border
        <input type="number" min={0} max={MAX_WIDTH} value={width} onChange={(e) => setWidth(e.target.value)} className="w-14 rounded-md border border-amber-200 bg-white px-2 py-0.5 text-slate-800" />
        px
      </label>
      <label className="flex items-center gap-1.5">Colour
        <input type="color" value={cleanColor(color)} onChange={(e) => setColor(e.target.value)} className="h-6 w-8 cursor-pointer rounded border border-amber-200 bg-white" />
        <span className="font-mono">{cleanColor(color)}</span>
      </label>
      <span className="h-5 w-16 rounded-md bg-slate-900" style={chapterBoxStyle({ width: cleanWidth(width), color: cleanColor(color) })} title="Preview" />
      <button type="button" disabled={busy || !changed} onClick={() => void save()} className="rounded-md bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 disabled:opacity-40">
        {busy ? 'Saving…' : 'Save'}
      </button>
      {note && <span className="font-semibold">{note}</span>}
    </div>
  );
}
