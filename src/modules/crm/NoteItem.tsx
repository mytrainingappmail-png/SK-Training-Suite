import { useState } from 'react';
import { editNote } from '../../repositories/crm/crmRepository';
import type { CrmNote } from '../../types/crm';
import { dateTime, errorBox, errorText, field, ghost, primary } from './ui';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Your own note can be corrected for 24 hours; the old words stay in the history. */
export default function NoteItem({ note, kind, author, mine, onSaved }: { note: CrmNote; kind: string; author: string; mine: boolean; onSaved: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [canEdit] = useState(() => mine && Date.now() - new Date(note.created_at).getTime() < DAY_MS);

  async function save() {
    setError('');
    try {
      await editNote(note.id, draft ?? '');
      setDraft(null);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold text-blue-700">{kind}</p>
      {draft === null ? <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{note.body}</p> : (
        <div className="space-y-2">
          <textarea className={field} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={!draft.trim()} onClick={() => void save()}>Save note</button>
            <button type="button" className={ghost} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p className={errorBox}>{error}</p>}
      <p className="mt-1 text-xs text-slate-400">
        {author} - {dateTime(note.created_at)}
        {canEdit && draft === null && <button type="button" className="ml-2 font-semibold text-blue-700" onClick={() => setDraft(note.body)}>Edit</button>}
      </p>
    </li>
  );
}
