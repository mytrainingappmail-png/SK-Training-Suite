// For CRM admins: who did what, and who downloaded what. Nothing here can be changed or deleted.

import { useEffect, useState } from 'react';
import { listActivityLog, listExportLog } from '../../repositories/crm/crmRepository';
import type { ActivityLogRow, CrmAccess, CrmPerson, ExportLogRow } from '../../types/crm';
import { HISTORY_ACTIONS } from './historyActions';
import { card, dateTime, errorBox, errorText, field, ghost } from './ui';

const PAGE = 50;

export default function AuditTab({ access, people, onOpenLead }: { access: CrmAccess; people: CrmPerson[]; onOpenLead: (id: string) => void }) {
  const [by, setBy] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<ActivityLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [exports, setExports] = useState<ExportLogRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listActivityLog(access.company_id, by, page, PAGE).then((r) => { setRows(r.rows); setTotal(r.total); }).catch((e) => setError(errorText(e)));
  }, [access.company_id, by, page]);
  useEffect(() => {
    listExportLog(access.company_id).then(setExports).catch((e) => setError(errorText(e)));
  }, [access.company_id]);

  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? 'Someone' : 'System');

  return (
    <div className="space-y-4">
      {error && <p className={errorBox}>{error}</p>}
      <section className={card}>
        <h3 className="mb-2 font-bold text-slate-900">Report downloads</h3>
        {exports.length === 0 ? <p className="text-sm text-slate-500">No downloads yet.</p> : (
          <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-sm">
            {exports.map((x) => <li key={x.id} className="py-1.5 text-slate-700">{dateTime(x.at)} - <b>{nameOf(x.by_id)}</b> - {x.row_count} leads ({x.format.toUpperCase()})</li>)}
          </ul>
        )}
      </section>

      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">Lead activity log</h3>
          <select className={`${field} !w-56`} aria-label="Done by" value={by} onChange={(e) => { setBy(e.target.value); setPage(0); }}>
            <option value="">Everyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((h) => (
            <li key={h.id} className="py-2">
              <p className="text-slate-800">
                <b>{HISTORY_ACTIONS[h.action] ?? h.action}</b>{h.from_value && h.to_value ? `: ${h.from_value} → ${h.to_value}` : h.to_value ? `: ${h.to_value}` : ''}
                {h.lead && <button type="button" className="ml-2 font-semibold text-blue-700" onClick={() => onOpenLead(h.lead_id)}>{h.lead.name} ({h.lead.lead_no})</button>}
              </p>
              {h.note && <p className="break-words text-slate-500">{h.note}</p>}
              <p className="text-xs text-slate-400">{nameOf(h.by_id)} - {dateTime(h.at)}</p>
            </li>
          ))}
        </ul>
        {total > PAGE && (
          <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
            <span>{page * PAGE + 1}-{page * PAGE + rows.length} of {total}</span>
            <span className="flex gap-2">
              <button type="button" className={ghost} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <button type="button" className={ghost} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
