// A line of employee-screen wording that the platform owner can change right where it shows (a small pencil only they see).
// {name} places in the wording are filled from `values`.

import { useEffect, useState } from 'react';
import { DEFAULT_TEXTS, fillText, isPlatformOwner, loadPlatformText, savePlatformText } from '../../services/platformTexts/platformTextService';
import type { PlatformTextKey } from '../../services/platformTexts/platformTextService';

export default function OwnerText({ textKey, values = {}, className }: { textKey: PlatformTextKey; values?: Record<string, string | number>; className?: string }) {
  const [template, setTemplate] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void loadPlatformText(textKey).then((t) => { if (!cancelled) setTemplate(t); });
    void isPlatformOwner().then((o) => { if (!cancelled) setOwner(o); });
    return () => { cancelled = true; };
  }, [textKey]);

  async function save(value: string) {
    setError('');
    try {
      setTemplate(await savePlatformText(textKey, value));
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  }

  if (draft !== null) {
    return (
      <span className="block w-full text-left">
        <input value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} aria-label="Wording for every company" className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-indigo-400" />
        <span className="mt-1 flex flex-wrap gap-2">
          <button type="button" onClick={() => void save(draft)} className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white">Save</button>
          <button type="button" onClick={() => { setDraft(null); setError(''); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">Cancel</button>
        </span>
        {error && <span className="mt-1 block text-xs font-normal text-red-600">{error}</span>}
      </span>
    );
  }

  return (
    <span className={className}>
      {template === null ? '' : fillText(template || DEFAULT_TEXTS[textKey], values)}
      {owner && template !== null && (
        <button type="button" onClick={(e) => { e.stopPropagation(); setDraft(template); }} title="Change this wording (only you, the platform owner, see this pencil)" aria-label="Change this wording" className="ml-1 rounded px-1 text-sm font-normal opacity-60 hover:opacity-100">✎</button>
      )}
    </span>
  );
}
