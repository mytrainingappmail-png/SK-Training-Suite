import { useState } from 'react';
import { requestLost } from '../../repositories/crm/crmRepository';
import type { CrmLead, CrmOption, LostRequestFields } from '../../types/crm';
import Modal from './Modal';
import { errorBox, errorText, field, ghost, label, primary } from './ui';

const EMPTY: LostRequestFields = { reason: '', employee_remarks: '', customer_feedback: '', competitor: '', last_interaction_date: '', final_follow_up: '' };

/** Ask the team leader to close a lead as lost. Everything except the competitor is required. */
export default function LostForm({ lead, options, onClose, onSaved }: { lead: CrmLead; options: CrmOption[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof LostRequestFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await requestLost(lead.id, v);
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Request Closed Lost - ${lead.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-500">Your team leader must approve this. The request stays on record.</p>
        <div>
          <span className={label}>Reason *</span>
          <select className={field} required value={v.reason} onChange={set('reason')}>
            <option value="">Choose</option>
            {options.filter((o) => o.kind === 'lost_reason' && o.active).map((o) => <option key={o.id} value={o.label}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <span className={label}>Your remarks *</span>
          <textarea className={field} rows={3} required minLength={10} value={v.employee_remarks} onChange={set('employee_remarks')} />
        </div>
        <div>
          <span className={label}>Customer feedback *</span>
          <textarea className={field} rows={2} required value={v.customer_feedback} onChange={set('customer_feedback')} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className={label}>Competitor (if any)</span>
            <input className={field} value={v.competitor} onChange={set('competitor')} />
          </div>
          <div>
            <span className={label}>Last talk with customer *</span>
            <input type="date" className={field} required value={v.last_interaction_date} onChange={set('last_interaction_date')} />
          </div>
        </div>
        <div>
          <span className={label}>Final follow-up details *</span>
          <textarea className={field} rows={2} required value={v.final_follow_up} onChange={set('final_follow_up')} />
        </div>
        {error && <p className={errorBox}>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghost} onClick={onClose}>Cancel</button>
          <button type="submit" className={primary} disabled={busy}>Send for approval</button>
        </div>
      </form>
    </Modal>
  );
}
