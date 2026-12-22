import { useCallback, useEffect, useState } from 'react';
import { documentLink, listDocuments, uploadDocument } from '../../repositories/crm/crmRepository';
import type { CrmDocument } from '../../types/crm';
import { card, dateTime, errorBox, errorText, label } from './ui';

const MAX_BYTES = 10 * 1024 * 1024;
const size = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export default function Documents({ companyId, leadId, locked }: { companyId: string; leadId: string; locked: boolean }) {
  const [rows, setRows] = useState<CrmDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => listDocuments(leadId).then(setRows).catch((e) => setError(errorText(e))), [leadId]);
  useEffect(() => { void load(); }, [load]);

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError('The file is bigger than 10 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await uploadDocument(companyId, leadId, file);
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function open(doc: CrmDocument) {
    setError('');
    try {
      window.location.assign(await documentLink(doc.path, doc.name));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section className={card}>
      <span className={label}>Documents</span>
      {!locked && (
        <input type="file" className="mb-2 block w-full text-sm" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" disabled={busy} onChange={add} />
      )}
      {busy && <p className="text-sm text-slate-500">Uploading...</p>}
      {error && <p className={errorBox}>{error}</p>}
      {rows.length === 0 ? <p className="text-sm text-slate-500">No documents yet (PDF, picture, Word or Excel, up to 10 MB).</p> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-800">{d.name}</span>
                <span className="text-xs text-slate-400">{size(d.size_bytes)} - {dateTime(d.uploaded_at)}</span>
              </span>
              <button type="button" className="shrink-0 font-semibold text-blue-700" onClick={() => void open(d)}>Download</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
