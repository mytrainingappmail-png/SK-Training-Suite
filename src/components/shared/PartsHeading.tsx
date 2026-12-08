// The line above the part cards: "This topic is divided into 3 parts". The wording belongs to the platform owner, who can
// change it right here (a small pencil only they can see); the change shows for every company.

import { useEffect, useState } from 'react';

import { DEFAULT_TEXTS, fillText, isPlatformOwner, loadPlatformText, savePlatformText } from '../../services/platformTexts/platformTextService';

export default function PartsHeading({ count }: { count: number }) {
  const [template, setTemplate] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void loadPlatformText('parts_heading').then((t) => { if (!cancelled) setTemplate(t); });
    void isPlatformOwner().then((o) => { if (!cancelled) setOwner(o); });
    return () => { cancelled = true; };
  }, []);

  async function save(value: string) {
    setBusy(true);
    setError('');
    try {
      setTemplate(await savePlatformText('parts_heading', value));
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  if (draft !== null) {
    return (
      <div className="w-full rounded-xl border border-indigo-200 bg-indigo-50 p-3">
        <label className="block text-xs font-semibold text-slate-600">
          Line above the part cards (for every company)
          <input value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400" />
        </label>
        <p className="mt-1 text-[11px] text-slate-500">Write {'{count}'} where the number of parts should appear. Preview: <b>{fillText(draft || DEFAULT_TEXTS.parts_heading, { count })}</b></p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void save(draft)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" disabled={busy} onClick={() => { setDraft(null); setError(''); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <h3 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-800">
      <span>{template === null ? '' : fillText(template, { count })}</span>
      {owner && template !== null && (
        <button type="button" onClick={() => setDraft(template)} title="Change this wording (only you, the platform owner, see this pencil)" aria-label="Change this wording" className="rounded-lg px-1.5 py-0.5 text-sm text-slate-400 hover:bg-slate-100 hover:text-indigo-600">✎</button>
      )}
    </h3>
  );
}
