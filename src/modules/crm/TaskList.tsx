import { useCallback, useEffect, useMemo, useState } from 'react';
import { listTasks, type TaskQuery } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmPerson, CrmTask } from '../../types/crm';
import TaskCard from './TaskCard';
import TaskForm from './TaskForm';
import { card, errorBox, errorText, field, ghost } from './ui';

const PAGE = 25;
const VIEWS: { id: TaskQuery['show']; label: string }[] = [
  { id: 'overdue', label: 'Overdue' }, { id: 'today', label: 'Today' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'open', label: 'All open' }, { id: 'closed', label: 'Closed' },
];

export default function TaskList({ access, people, onOpenLead, version }: { access: CrmAccess; people: CrmPerson[]; onOpenLead: (id: string) => void; version: number }) {
  const isAdmin = access.role === 'admin';
  const [show, setShow] = useState<TaskQuery['show']>('open');
  const [who, setWho] = useState(isAdmin ? '' : access.employee_id);
  const [meetingsOnly, setMeetingsOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<CrmTask[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<CrmTask | null>(null);

  const assignees = useMemo(() => (who ? [who] : null), [who]);
  const load = useCallback(async () => {
    try {
      const res = await listTasks(access.company_id, { assignees, show, meetingsOnly, page, pageSize: PAGE });
      setRows(res.rows);
      setTotal(res.total);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [access.company_id, assignees, show, meetingsOnly, page]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, version]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" onClick={() => { setShow(v.id); setPage(0); }}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold ${show === v.id ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>
            {v.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {(isAdmin || access.has_team) && (
          <select className={`${field} !w-56`} aria-label="Whose tasks" value={who} onChange={(e) => { setWho(e.target.value); setPage(0); }}>
            <option value="">Everyone</option>
            {people.filter((p) => p.crm_role).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={meetingsOnly} onChange={(e) => { setMeetingsOnly(e.target.checked); setPage(0); }} /> Meetings and visits only
        </label>
      </div>
      {error && <p className={errorBox}>{error}</p>}
      {rows.length === 0 ? <p className={`${card} text-center text-sm text-slate-500`}>No tasks here.</p> : (
        <ul className="space-y-2">
          {rows.map((t) => (
            <TaskCard key={t.id} task={t} assignee={people.find((p) => p.id === t.assignee_id)?.name ?? ''} onChanged={load} onEdit={() => setEditing(t)} onOpenLead={() => onOpenLead(t.lead_id)} />
          ))}
        </ul>
      )}
      {total > PAGE && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>{page * PAGE + 1}-{page * PAGE + rows.length} of {total}</span>
          <span className="flex gap-2">
            <button type="button" className={ghost} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button type="button" className={ghost} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </div>
      )}
      {editing && (
        <TaskForm leadId={editing.lead_id} task={editing} type={editing.type} people={people} defaultAssignee={access.employee_id}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
      )}
    </div>
  );
}
