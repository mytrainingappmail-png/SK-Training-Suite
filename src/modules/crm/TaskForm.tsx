import { useState } from 'react';
import { saveTask } from '../../repositories/crm/crmRepository';
import type { CrmPerson, CrmTask, TaskType } from '../../types/crm';
import { TASK_LABELS, isMeeting } from '../../utils/crmWork';
import Modal from './Modal';
import { errorBox, errorText, field, ghost, label, localInput, primary } from './ui';

const REMINDERS = [{ minutes: 0, text: 'At the time' }, { minutes: 15, text: '15 minutes before' }, { minutes: 30, text: '30 minutes before' },
  { minutes: 60, text: '1 hour before' }, { minutes: 1440, text: '1 day before' }];

interface Props {
  leadId: string;
  task?: CrmTask | null;
  type: TaskType;
  people: CrmPerson[];
  defaultAssignee: string;
  onClose: () => void;
  onSaved: () => void;
}

export default function TaskForm({ leadId, task, type: firstType, people, defaultAssignee, onClose, onSaved }: Props) {
  const [type, setType] = useState<TaskType>(task?.type ?? firstType);
  const [v, setV] = useState({
    title: task?.title ?? '',
    description: task?.description ?? '',
    due: localInput(task?.due_at ?? null),
    priority: task?.priority ?? 'normal',
    assignee_id: task?.assignee_id ?? defaultAssignee,
    location: task?.location ?? '',
    meeting_link: task?.meeting_link ?? '',
    remind_minutes: String(task?.remind_minutes ?? 30),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { due, ...rest } = v;
      await saveTask(task?.id ?? null, leadId, { ...rest, type, title: v.title || TASK_LABELS[type], due_at: due ? new Date(due).toISOString() : '' });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={task ? 'Edit task' : isMeeting(type) ? `Schedule ${TASK_LABELS[type]}` : 'Add task'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className={label}>Type</span>
          <select className={field} value={type} disabled={!!task} onChange={(e) => setType(e.target.value as TaskType)}>
            {Object.entries(TASK_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </div>
        <div>
          <span className={label}>Title</span>
          <input className={field} placeholder={TASK_LABELS[type]} value={v.title} onChange={set('title')} />
        </div>
        <div>
          <span className={label}>Date and time *</span>
          <input type="datetime-local" required className={field} value={v.due} onChange={set('due')} />
        </div>
        <div>
          <span className={label}>Reminder</span>
          <select className={field} value={v.remind_minutes} onChange={set('remind_minutes')}>
            {REMINDERS.map((r) => <option key={r.minutes} value={r.minutes}>{r.text}</option>)}
          </select>
        </div>
        <div>
          <span className={label}>Priority</span>
          <select className={field} value={v.priority} onChange={set('priority')}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
        </div>
        <div>
          <span className={label}>Assigned to</span>
          <select className={field} value={v.assignee_id} onChange={set('assignee_id')}>
            {people.filter((p) => p.crm_role).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {isMeeting(type) && (
          <>
            <div>
              <span className={label}>Place</span>
              <input className={field} value={v.location} onChange={set('location')} />
            </div>
            <div>
              <span className={label}>Meeting link</span>
              <input className={field} placeholder="https://" value={v.meeting_link} onChange={set('meeting_link')} />
            </div>
          </>
        )}
        <div className="sm:col-span-2">
          <span className={label}>Details</span>
          <textarea className={field} rows={2} value={v.description} onChange={set('description')} />
        </div>
        {error && <p className={`${errorBox} sm:col-span-2`}>{error}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className={ghost} onClick={onClose}>Cancel</button>
          <button type="submit" className={primary} disabled={busy}>Save task</button>
        </div>
      </form>
    </Modal>
  );
}
