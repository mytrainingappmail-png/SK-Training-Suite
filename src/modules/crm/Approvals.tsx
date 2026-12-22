import { useCallback, useEffect, useState } from 'react';
import { listLostRequests } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLostRequest, CrmPerson } from '../../types/crm';
import LostCard from './LostCard';
import { card, errorBox, errorText } from './ui';

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  onOpenLead: (id: string) => void;
  onChanged: () => void;
  version: number;
}

export default function Approvals({ access, people, onOpenLead, onChanged, version }: Props) {
  const [pendingOnly, setPendingOnly] = useState(true);
  const [rows, setRows] = useState<CrmLostRequest[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(
    () => listLostRequests(access.company_id, { pendingOnly }).then(setRows).catch((e) => setError(errorText(e))),
    [access.company_id, pendingOnly],
  );
  useEffect(() => { void load(); }, [load, version]);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} /> Waiting for approval only
      </label>
      {error && <p className={errorBox}>{error}</p>}
      {rows.length === 0 ? <p className={`${card} text-center text-sm text-slate-500`}>No Closed Lost requests here.</p> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <LostCard key={r.id} request={r} access={access} people={people} ownerId={r.lead?.owner_id}
              onChanged={() => { void load(); onChanged(); }} onOpenLead={() => onOpenLead(r.lead_id)} />
          ))}
        </ul>
      )}
    </div>
  );
}
