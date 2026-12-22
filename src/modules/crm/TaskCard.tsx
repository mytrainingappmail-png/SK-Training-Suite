import { useState } from 'react';
import { closeTask } from '../../repositories/crm/crmRepository';
import type { CrmTask } from '../../types/crm';
import { TASK_LABELS, googleCalendarLink, icsFile, isMeeting } from '../../utils/crmWork';
import { dateTime, downloadCalendar, errorBox, errorText, field, ghost, overdue, primary } from './ui';

const STATUS: Record<CrmTask['status'], string> = { pending: 'Pending', in_progress: 'In Progress', completed: 'Completed', cancelled: 'Cancelled' };

interface Props {
  task: CrmTask;
  assignee: string;
  onChanged: () => void;
  onEdit: () => void;
  onOpenLead?: () => void;
}

export default function TaskCard({ task, assignee, onChanged, onEdit, onOpenLead }: Props) {
  const [closing, setClosing] = useState<'completed' | 'cancelled' | null>(null);
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState('');
  const open = task.status === 'pending' || task.status === 'in_progress';
  const late = open && overdue(task.due_at);
  const meeting = isMeeting(task.type);
  const event = {
    title: `${task.title}${task.lead ? ` - ${task.lead.name}` : ''}`,
    start: task.due_at,
    details: [task.description, task.meeting_link].filter(Boolean).join('\n'),
    location: task.location ?? undefined,
    remindMinutes: task.remind_minutes,
  };

  async function close(status: 'in_progress' | 'completed' | 'cancelled') {
    setError('');
    try {
      await closeTask(task.id, status, outcome);
      setClosing(null);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  }

  // meetings need a few words on what happened; other tasks close in one tap
  const finish = (status: 'completed' | 'cancelled') => (meeting ? setClosing(status) : void close(status));

  return (
    <li className={`rounded-xl border p-3 ${late ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{task.title}</p>
          <p className="text-xs text-slate-500">{TASK_LABELS[task.type]}{assignee ? ` - ${assignee}` : ''}{task.priority === 'high' ? ' - High priority' : ''}</p>
          {task.lead && (
            <button type="button" className="text-sm font-semibold text-blue-700" onClick={onOpenLead}>{task.lead.name} ({task.lead.lead_no})</button>
          )}
        </div>
        <div className="text-right">
          <p className={`text-sm font-semibold ${late ? 'text-red-600' : 'text-slate-800'}`}>{dateTime(task.due_at)}</p>
          <p className="text-xs text-slate-500">{late ? 'Overdue' : STATUS[task.status]}</p>
        </div>
      </div>
      {task.location && <p className="text-sm text-slate-600">{task.location}</p>}
      {task.meeting_link && /^https?:\/\//i.test(task.meeting_link) && (
        <a className="break-all text-sm text-blue-700 underline" href={task.meeting_link} target="_blank" rel="noreferrer">{task.meeting_link}</a>
      )}
      {task.description && <p className="whitespace-pre-wrap break-words text-sm text-slate-600">{task.description}</p>}
      {task.outcome && <p className="mt-1 break-words text-sm text-slate-800"><b>Result:</b> {task.outcome}</p>}
      {error && <p className={`${errorBox} mt-2`}>{error}</p>}
      {open && !closing && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={() => finish('completed')}>Done</button>
          {task.status === 'pending' && <button type="button" className={ghost} onClick={() => void close('in_progress')}>Start</button>}
          <button type="button" className={ghost} onClick={onEdit}>Reschedule</button>
          <button type="button" className={ghost} onClick={() => finish('cancelled')}>Cancel task</button>
          <a className={ghost} href={googleCalendarLink(event)} target="_blank" rel="noreferrer">Google Calendar</a>
          <button type="button" className={ghost} onClick={() => downloadCalendar(icsFile(event, task.id))}>Calendar file</button>
        </div>
      )}
      {closing && (
        <div className="mt-2 space-y-2">
          <textarea className={field} rows={2} placeholder={closing === 'completed' ? 'What happened?' : 'Why was it cancelled?'} value={outcome} onChange={(e) => setOutcome(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={!outcome.trim()} onClick={() => void close(closing)}>Save result</button>
            <button type="button" className={ghost} onClick={() => setClosing(null)}>Back</button>
          </div>
        </div>
      )}
    </li>
  );
}
