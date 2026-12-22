import { useState } from 'react';
import { logActivity } from '../../repositories/crm/crmRepository';
import type { ActivityType, CrmOption } from '../../types/crm';
import { ACTIVITY_LABELS } from '../../utils/crmWork';
import Modal from './Modal';
import { errorBox, errorText, field, ghost, label, primary } from './ui';

interface Props {
  leadId: string;
  type: ActivityType;
  options: CrmOption[];
  onClose: () => void;
  onSaved: () => void;
}

export default function ActivityForm({ leadId, type: firstType, options, onClose, onSaved }: Props) {
  const [type, setType] = useState<ActivityType>(firstType);
  const [v, setV] = useState({ outcome: '', customer_response: '', remarks: '', next_action: '', next: '', happened: '', minutes: '', recording_url: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [key]: e.target.value });
  const isCall = type === 'outbound_call' || type === 'incoming_call';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await logActivity(leadId, {
        type,
        outcome: v.outcome,
        customer_response: v.customer_response,
        remarks: v.remarks,
        next_action: v.next_action,
        next_follow_up_at: v.next ? new Date(v.next).toISOString() : '',
        happened_at: v.happened ? new Date(v.happened).toISOString() : '',
        duration_seconds: isCall && v.minutes ? String(Math.round(Number(v.minutes) * 60)) : '',
        recording_url: isCall ? v.recording_url : '',
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={isCall ? 'Log call' : 'Add activity'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className={label}>Activity type</span>
          <select className={field} value={type} onChange={(e) => setType(e.target.value as ActivityType)}>
            {Object.entries(ACTIVITY_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </div>
        <div>
          <span className={label}>Outcome</span>
          <select className={field} value={v.outcome} onChange={set('outcome')}>
            <option value="">-</option>
            {options.filter((o) => o.kind === 'activity_outcome' && o.active).map((o) => <option key={o.id} value={o.label}>{o.label}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <span className={label}>Customer response</span>
          <input className={field} value={v.customer_response} onChange={set('customer_response')} />
        </div>
        <div className="sm:col-span-2">
          <span className={label}>Remarks</span>
          <textarea className={field} rows={3} value={v.remarks} onChange={set('remarks')} />
        </div>
        <div>
          <span className={label}>Next action</span>
          <input className={field} value={v.next_action} onChange={set('next_action')} />
        </div>
        <div>
          <span className={label}>Next follow-up</span>
          <input type="datetime-local" className={field} value={v.next} onChange={set('next')} />
        </div>
        <div>
          <span className={label}>When (blank = now)</span>
          <input type="datetime-local" className={field} value={v.happened} onChange={set('happened')} />
        </div>
        {isCall && (
          <>
            <div>
              <span className={label}>Call length (minutes)</span>
              <input type="number" min="0" step="0.5" className={field} value={v.minutes} onChange={set('minutes')} />
            </div>
            <div className="sm:col-span-2">
              <span className={label}>Recording link (only if legally allowed)</span>
              <input type="url" className={field} placeholder="https://" value={v.recording_url} onChange={set('recording_url')} />
            </div>
          </>
        )}
        {error && <p className={`${errorBox} sm:col-span-2`}>{error}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className={ghost} onClick={onClose}>Cancel</button>
          <button type="submit" className={primary} disabled={busy}>Save activity</button>
        </div>
      </form>
    </Modal>
  );
}
