import { useCallback, useEffect, useState } from 'react';
import { listAlerts, markAlertsRead } from '../../repositories/crm/crmRepository';
import type { CrmAlert } from '../../types/crm';
import { card, dateTime, errorBox, errorText, ghost } from './ui';

export default function Alerts({ onOpenLead, onRead, version }: { onOpenLead: (id: string) => void; onRead: () => void; version: number }) {
  const [rows, setRows] = useState<CrmAlert[]>([]);
  const [error, setError] = useState('');
  const [permission, setPermission] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));

  const load = useCallback(() => listAlerts().then(setRows).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load, version]);

  async function read(id: number | null) {
    try {
      await markAlertsRead(id);
      await load();
      onRead();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghost} onClick={() => void read(null)}>Mark all as read</button>
        {permission === 'default' && (
          <button type="button" className={ghost} onClick={() => void Notification.requestPermission().then(setPermission)}>Turn on browser alerts</button>
        )}
        {permission === 'granted' && <span className="self-center text-xs text-slate-500">Browser alerts are on while the CRM is open.</span>}
      </div>
      {error && <p className={errorBox}>{error}</p>}
      {rows.length === 0 ? <p className={`${card} text-center text-sm text-slate-500`}>No alerts yet.</p> : (
        <ul className="space-y-2">
          {rows.map((a) => (
            <li key={a.id}>
              <button type="button" className={`w-full rounded-xl border p-3 text-left ${a.read_at ? 'border-slate-200 bg-white' : 'border-blue-300 bg-blue-50'}`}
                onClick={() => { if (!a.read_at) void read(a.id); if (a.lead_id) onOpenLead(a.lead_id); }}>
                <span className="block font-semibold text-slate-900">{a.title}</span>
                {a.body && <span className="block text-sm text-slate-600">{a.body}</span>}
                <span className="text-xs text-slate-400">{dateTime(a.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
