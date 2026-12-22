import { useState } from 'react';
import { decideLost } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLostRequest, CrmPerson } from '../../types/crm';
import { canDecide } from './lostRules';
import { dateTime, day, errorBox, errorText, field, ghost } from './ui';

const STATUS = { pending: 'Pending TL Approval', approved: 'Approved', rejected: 'Rejected' };
const TONE = { pending: 'bg-amber-100 text-amber-800', approved: 'bg-red-100 text-red-700', rejected: 'bg-emerald-100 text-emerald-700' };

interface Props {
  request: CrmLostRequest;
  access: CrmAccess;
  people: CrmPerson[];
  ownerId: string | null | undefined;
  onChanged: () => void;
  onOpenLead?: () => void;
}

export default function LostCard({ request: r, access, people, ownerId, onChanged, onOpenLead }: Props) {
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? (id === access.employee_id ? 'You' : 'Someone') : '');

  async function decide(approve: boolean) {
    setBusy(true);
    setError('');
    try {
      await decideLost(r.id, approve, remarks);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onOpenLead && r.lead
          ? <button type="button" className="font-semibold text-blue-700" onClick={onOpenLead}>{r.lead.name} ({r.lead.lead_no})</button>
          : <span className="font-semibold text-slate-900">Closed Lost request</span>}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{STATUS[r.status]}</span>
      </div>
      <div className="mt-2 space-y-1 break-words text-slate-700">
        <p><b>Reason:</b> {r.reason}</p>
        <p><b>Employee remarks:</b> {r.employee_remarks}</p>
        <p><b>Customer feedback:</b> {r.customer_feedback}</p>
        {r.competitor && <p><b>Competitor:</b> {r.competitor}</p>}
        <p><b>Last talk:</b> {day(r.last_interaction_date)}</p>
        <p><b>Final follow-up:</b> {r.final_follow_up}</p>
      </div>
      <p className="mt-1 text-xs text-slate-400">{nameOf(r.requested_by)} - {dateTime(r.requested_at)} - was at {r.previous_stage}</p>
      {r.decided_at && (
        <p className="mt-2 rounded-lg bg-slate-50 p-2 text-slate-800">
          <b>Team leader remarks:</b> {r.tl_remarks}
          <span className="block text-xs text-slate-400">{nameOf(r.decided_by)} - {dateTime(r.decided_at)} - now {r.final_stage}</span>
        </p>
      )}
      {error && <p className={`${errorBox} mt-2`}>{error}</p>}
      {canDecide(r, access, ownerId) && (
        <div className="mt-2 space-y-2">
          <textarea className={field} rows={2} placeholder="Your remarks (required)" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || remarks.trim().length < 3} onClick={() => void decide(true)}>Approve lost</button>
            <button type="button" className={ghost} disabled={busy || remarks.trim().length < 3} onClick={() => void decide(false)}>Reject and keep open</button>
          </div>
        </div>
      )}
    </li>
  );
}
