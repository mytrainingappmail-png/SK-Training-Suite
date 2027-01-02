// The "Heading" and "Theme" menus of the writing toolbar.

import type { Editor } from '@tiptap/react';
import { HEADING_LEVELS, HEADING_LOOKS } from './headingLook';
import { THEMES, themeVars } from './textStyling';

const panel = 'w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-3 text-left shadow-xl';
const choice = (on: boolean) => `rounded-md border px-2 py-1.5 text-xs font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-indigo-50'}`;

export function HeadingMenu({ editor }: { editor: Editor }) {
  const level = HEADING_LEVELS.find(([l]) => editor.isActive('heading', { level: l }))?.[0] ?? 0;
  const look = String(editor.getAttributes('heading').hs ?? '');

  function setLevel(next: 1 | 2 | 3 | 0) {
    if (!next) editor.chain().focus().setParagraph().run();
    else editor.chain().focus().setHeading({ level: next }).run();
  }
  function setLook(hs: string) {
    const chain = editor.chain().focus();
    if (!level) chain.setHeading({ level: 2 });
    chain.updateAttributes('heading', { hs: hs || null }).run();
  }

  return (
    <div className={panel} data-heading-menu>
      <p className="mb-1.5 text-xs font-semibold text-slate-400">This line is</p>
      <div className="grid grid-cols-2 gap-1.5">
        {HEADING_LEVELS.map(([l, label]) => (
          <button key={l} type="button" aria-pressed={level === l} onMouseDown={(e) => e.preventDefault()} onClick={() => setLevel(l)} className={choice(level === l)}>{label}</button>
        ))}
        <button type="button" aria-pressed={!level} onMouseDown={(e) => e.preventDefault()} onClick={() => setLevel(0)} className={choice(!level)}>Normal text</button>
      </div>
      <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-400">Heading design</p>
      <div className="space-y-1.5">
        {HEADING_LOOKS.map(([key, label]) => (
          <button key={key || 'plain'} type="button" aria-pressed={!!level && look === key} onMouseDown={(e) => e.preventDefault()} onClick={() => setLook(key)}
            className={`block w-full rounded-md border p-1.5 text-left ${level && look === key ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
            <h3 data-hs={key || undefined} className="text-sm font-bold text-slate-800" style={{ margin: 0 }}>{label}</h3>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ThemePanel({ value, onPick }: { value: string; onPick: (color: string) => void }) {
  return (
    <div className={panel} data-theme-menu>
      <p className="text-xs font-semibold text-slate-400">Lesson theme</p>
      <p className="mb-2 mt-0.5 text-[11px] text-slate-500">One colour for all headings, table tops, boxes and bullets on this page.</p>
      <div className="grid grid-cols-2 gap-1.5">
        {THEMES.map(([color, label]) => (
          <button key={color} type="button" aria-pressed={value === color} onMouseDown={(e) => { e.preventDefault(); onPick(color); }}
            className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs font-semibold text-slate-700 ${value === color ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
            <span className="h-4 w-4 flex-shrink-0 rounded-full" style={{ background: themeVars(color)['--th'] }} />{label}
          </button>
        ))}
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
        <input type="color" aria-label="My theme colour" value={value || '#1E3A8A'} onChange={(e) => onPick(e.target.value)} className="h-7 w-10 cursor-pointer rounded border border-slate-200 bg-white p-0.5" />
        My own colour
      </label>
      <button type="button" onMouseDown={(e) => { e.preventDefault(); onPick(''); }} className="mt-2 w-full rounded-md px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">No theme</button>
    </div>
  );
}
