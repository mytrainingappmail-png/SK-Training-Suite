// Platform owner only: how each company is using the CRM. Numbers only, no customer details.

import { useEffect, useState } from 'react';
import { getOwnerOverview } from '../../repositories/crm/crmRepository';
import type { OwnerCompanyRow } from '../../types/crm';
import { card, day, errorBox, errorText } from './ui';

export default function OwnerOverview() {
  const [rows, setRows] = useState<OwnerCompanyRow[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getOwnerOverview().then(setRows).catch((e) => setError(errorText(e)));
  }, []);

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-500">CRM use in every company. Customer names and numbers stay inside each company.</p>
      {error && <p className={errorBox}>{error}</p>}
      {rows?.length === 0 && <p className={`${card} text-center text-sm text-slate-500`}>No company is using the CRM yet. Turn it on under Admin, then Company Modules.</p>}
      {!!rows?.length && (
        <div className={`${card} overflow-x-auto !p-0`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>{['Company', 'CRM', 'Users', 'Leads', 'Open', 'Won', 'Lost', 'Last activity'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.company_code}>
                  <td className="px-3 py-2 font-semibold text-slate-900">{r.company_name} <span className="text-xs font-normal text-slate-400">{r.company_code}</span></td>
                  <td className="px-3 py-2 text-slate-600">{r.enabled ? 'On' : 'Off'}</td>
                  <td className="px-3 py-2 text-slate-700">{r.users}</td>
                  <td className="px-3 py-2 text-slate-700">{r.leads}</td>
                  <td className="px-3 py-2 text-slate-700">{r.open_leads}</td>
                  <td className="px-3 py-2 text-slate-700">{r.won}</td>
                  <td className="px-3 py-2 text-slate-700">{r.lost}</td>
                  <td className="px-3 py-2 text-slate-500">{day(r.last_activity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
