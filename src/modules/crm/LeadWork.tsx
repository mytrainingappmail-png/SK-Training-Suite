// Inside the lead panel: quick actions, meetings and tasks, and the activity timeline.

import { useCallback, useEffect, useState } from 'react';
import { listActivities, listTasks } from '../../repositories/crm/crmRepository';
import type { ActivityType, CrmAccess, CrmActivity, CrmLead, CrmOption, CrmPerson, CrmTask, TaskType } from '../../types/crm';
import type { StepAction } from '../../utils/crmScore';
import { ACTIVITY_LABELS, duration } from '../../utils/crmWork';
import ActivityForm from './ActivityForm';
import TaskCard from './TaskCard';
import TaskForm from './TaskForm';
import { card, dateTime, errorBox, errorText, ghost, label } from './ui';

interface Props {
  lead: CrmLead;
  access: CrmAccess;
  people: CrmPerson[];
  options: CrmOption[];
  onChanged: () => void;
  /** a form asked for from outside (the "Next action" button) */
  quick: Extract<StepAction, { kind: 'activity' | 'task' }> | null;
  onQuickDone: () => void;
}

const SCHEDULE: { type: TaskType; text: string }[] = [
  { type: 'f2f', text: 'Schedule F2F' }, { type: 'vc', text: 'Schedule VC' }, { type: 'site_visit', text: 'Schedule Site Visit' },
  { type: 'revisit', text: 'Schedule Revisit' }, { type: 'call_back', text: 'Add Task' },
];

export default function LeadWork({ lead, access, people, options, onChanged, quick, onQuickDone }: Props) {
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [error, setError] = useState('');
  const [activity, setActivity] = useState<ActivityType | null>(null);
  const [task, setTask] = useState<{ type: TaskType; edit: CrmTask | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, t] = await Promise.all([
        listActivities(lead.id),
        listTasks(access.company_id, { leadId: lead.id, assignees: null, show: 'all', page: 0, pageSize: 100 }),
      ]);
      setActivities(a);
      setTasks(t.rows.map((r) => ({ ...r, lead: null })));
    } catch (e) {
      setError(errorText(e));
    }
  }, [lead.id, access.company_id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? (id === access.employee_id ? 'You' : 'Someone') : '');
  const close = () => { setActivity(null); setTask(null); onQuickDone(); };
  const saved = () => { close(); void load(); onChanged(); };
  const logging = activity ?? (quick?.kind === 'activity' ? quick.type : null);
  const planning = task ?? (quick?.kind === 'task' ? { type: quick.type, edit: null } : null);
  const locked = !!lead.archived_at;

  return (
    <>
      {error && <p className={errorBox}>{error}</p>}
      {!locked && (
        <section className={card}>
          <span className={label}>Quick actions</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghost} onClick={() => setActivity('outbound_call')}>Log call</button>
            <button type="button" className={ghost} onClick={() => setActivity('follow_up')}>Add activity</button>
            {SCHEDULE.map((s) => <button key={s.type} type="button" className={ghost} onClick={() => setTask({ type: s.type, edit: null })}>{s.text}</button>)}
          </div>
        </section>
      )}

      <section className={card}>
        <span className={label}>Meetings and tasks</span>
        {tasks.length === 0 ? <p className="text-sm text-slate-500">Nothing scheduled.</p> : (
          <ul className="space-y-2">
            {tasks.map((t) => <TaskCard key={t.id} task={t} assignee={nameOf(t.assignee_id)} onChanged={saved} onEdit={() => setTask({ type: t.type, edit: t })} />)}
          </ul>
        )}
      </section>

      <section className={card}>
        <span className={label}>Activity timeline</span>
        {activities.length === 0 ? <p className="text-sm text-slate-500">No activity yet.</p> : (
          <ol className="space-y-3 border-l-2 border-blue-200 pl-3">
            {activities.map((a) => (
              <li key={a.id} className="text-sm">
                <p className="font-semibold text-slate-900">
                  {ACTIVITY_LABELS[a.type]}{a.outcome ? ` - ${a.outcome}` : ''}{duration(a.duration_seconds) ? ` (${duration(a.duration_seconds)})` : ''}
                </p>
                {a.customer_response && <p className="break-words text-slate-700"><b>Customer:</b> {a.customer_response}</p>}
                {a.remarks && <p className="whitespace-pre-wrap break-words text-slate-700">{a.remarks}</p>}
                {a.next_action && <p className="break-words text-slate-600"><b>Next:</b> {a.next_action}{a.next_follow_up_at ? ` on ${dateTime(a.next_follow_up_at)}` : ''}</p>}
                {a.recording_url && <a className="text-blue-700 underline" href={a.recording_url} target="_blank" rel="noreferrer">Recording</a>}
                <p className="text-xs text-slate-400">{nameOf(a.by_id)} - {dateTime(a.happened_at)}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {logging && <ActivityForm leadId={lead.id} type={logging} options={options} onClose={close} onSaved={saved} />}
      {planning && (
        <TaskForm leadId={lead.id} task={planning.edit} type={planning.type} people={people} defaultAssignee={lead.owner_id ?? access.employee_id}
          onClose={close} onSaved={saved} />
      )}
    </>
  );
}
