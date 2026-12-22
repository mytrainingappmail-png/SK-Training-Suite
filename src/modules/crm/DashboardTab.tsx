// The sales command centre. Every number is counted from real records, for the leads this person may see.

import { useEffect, useMemo, useState } from 'react';
import { getDashboard } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmPerson, CrmStage, Dashboard, PersonOrg, ReportFilters } from '../../types/crm';
import { toPayload } from '../../utils/crmReport';
import Bars, { type BarRow } from './Bars';
import { card, errorBox, errorText, field, ghost, label } from './ui';

type Kpi = keyof Dashboard['kpis'];

const TILES: { key: Kpi; text: string; tone: string }[] = [
  { key: 'total', text: 'Total Leads', tone: '#2563EB' },
  { key: 'new_today', text: 'New Today', tone: '#0891B2' },
  { key: 'assigned', text: 'Assigned', tone: '#4F46E5' },
  { key: 'contacted', text: 'Contacted', tone: '#0D9488' },
  { key: 'qualified', text: 'Qualified', tone: '#7C3AED' },
  { key: 'meetings', text: 'Meetings Scheduled', tone: '#9333EA' },
  { key: 'vc', text: 'VC Meetings', tone: '#A21CAF' },
  { key: 'site_visits', text: 'Site Visits', tone: '#0369A1' },
  { key: 'revisits', text: 'Revisit Scheduled', tone: '#0E7490' },
  { key: 'negotiation', text: 'Negotiation', tone: '#B45309' },
  { key: 'won', text: 'Closed Won', tone: '#15803D' },
  { key: 'lost', text: 'Closed Lost', tone: '#B91C1C' },
  { key: 'overdue', text: 'Overdue Follow-ups', tone: '#DC2626' },
  { key: 'pending_tasks', text: 'Pending Tasks', tone: '#475569' },
];

const monthName = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  org: PersonOrg[];
  stages: CrmStage[];
  filters: ReportFilters;
  onFilters: (f: ReportFilters) => void;
  /** open the report list with these extra filters */
  onDrill: (extra: Partial<ReportFilters>) => void;
  onOpenTasks: () => void;
  version: number;
}

export default function DashboardTab({ access, people, org, stages, filters, onFilters, onDrill, onOpenTasks, version }: Props) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const team = access.role === 'admin' || access.has_team;
  const payload = useMemo(() => JSON.stringify(toPayload({ ...filters, segment: '' }, people, org)), [filters, people, org]);

  useEffect(() => {
    getDashboard(JSON.parse(payload)).then((d) => { setData(d); setError(''); }).catch((e) => setError(errorText(e)));
  }, [payload, version]);

  if (error) return <p className={errorBox}>{error}</p>;
  if (!data) return <p className="py-10 text-center text-sm text-slate-500">Loading dashboard...</p>;

  const k = data.kpis;
  const person = new Map(people.map((p) => [p.id, p]));

  /** employee rows added up by team leader or by branch */
  const grouped = (keyOf: (p: CrmPerson | undefined) => string | null | undefined): BarRow[] => {
    const sums = new Map<string, BarRow>();
    data.by_owner.forEach((o) => {
      if (!o.owner_id) return;
      const key = keyOf(person.get(o.owner_id)) || 'Not set';
      const row = sums.get(key) ?? { key, label: key, value: 0, second: 0 };
      row.value += o.leads;
      row.second = (row.second ?? 0) + o.won;
      sums.set(key, row);
    });
    return [...sums.values()].sort((a, b) => b.value - a.value);
  };

  const employees: BarRow[] = data.by_owner
    .map((o) => ({ key: o.owner_id ?? '', label: o.owner_id ? person.get(o.owner_id)?.name ?? 'Someone' : 'Unassigned', value: o.leads, second: o.won }))
    .sort((a, b) => b.value - a.value);
  const stageRows: BarRow[] = stages.map((s) => ({ key: s.id, label: s.name, value: data.by_stage.find((x) => x.stage_id === s.id)?.leads ?? 0 })).filter((r) => r.value > 0);
  const f = data.follow_up;

  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <div>
          <span className={label}>Leads created from</span>
          <input type="date" className={field} value={filters.created_from} onChange={(e) => onFilters({ ...filters, created_from: e.target.value })} />
        </div>
        <div>
          <span className={label}>to</span>
          <input type="date" className={field} value={filters.created_to} onChange={(e) => onFilters({ ...filters, created_to: e.target.value })} />
        </div>
        {team && (
          <div>
            <span className={label}>Employee</span>
            <select className={field} value={filters.employee} onChange={(e) => onFilters({ ...filters, employee: e.target.value })}>
              <option value="">Everyone</option>
              {people.filter((p) => p.crm_role).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}
        <button type="button" className={ghost} onClick={() => onDrill({})}>Open report</button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {TILES.map((t) => (
          <button key={t.key} type="button" onClick={() => (t.key === 'pending_tasks' ? onOpenTasks() : onDrill({ segment: t.key === 'total' ? '' : t.key }))}
            className={`${card} !p-3 text-left hover:shadow-md`} style={{ borderTop: `4px solid ${t.tone}` }}>
            <span className="block text-2xl font-bold text-slate-900">{k[t.key]}</span>
            <span className="text-xs font-semibold text-slate-500">{t.text}</span>
          </button>
        ))}
        <div className={`${card} !p-3`} style={{ borderTop: '4px solid #16A34A' }}>
          <span className="block text-2xl font-bold text-slate-900">{k.total ? Math.round((k.won / k.total) * 1000) / 10 : 0}%</span>
          <span className="text-xs font-semibold text-slate-500">Conversion Rate</span>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Bars title="Lead generation trend" note="Leads created in each month (last 12 months)" rows={data.by_month.map((m) => ({ key: m.month, label: monthName(m.month), value: m.leads }))} />
        <Bars title="Lead source performance" series={['Leads', 'Won']} rows={data.by_source.map((s) => ({ key: s.source, label: s.source, value: s.leads, second: s.won }))}
          onPick={(key) => onDrill(key === 'Not set' ? {} : { source: key })} />
        <Bars title="Stage-wise lead distribution" rows={stageRows} onPick={(id) => onDrill({ stage_id: id })} />
        <Bars title="Monthly conversion trend" note="Of the leads created in that month, how many are won" suffix="%"
          rows={data.by_month.map((m) => ({ key: m.month, label: monthName(m.month), value: m.leads ? Math.round((m.won / m.leads) * 100) : 0 }))} />
        {team && <Bars title="Employee-wise performance" series={['Leads', 'Won']} rows={employees} onPick={(id) => id && onDrill({ employee: id })} />}
        {team && <Bars title="Team-leader-wise performance" series={['Leads', 'Won']} rows={grouped((p) => p?.manager_name)} onPick={(name) => name !== 'Not set' && onDrill({ team_leader: name })} />}
        {team && <Bars title="Branch-wise performance" series={['Leads', 'Won']} rows={grouped((p) => p?.branch_name)} onPick={(name) => name !== 'Not set' && onDrill({ branch: name })} />}
        <Bars title="Site visit vs booking" rows={[
          { key: 'visited', label: 'Visit done', value: data.visits.visited },
          { key: 'both', label: 'Visited and booked', value: data.visits.visited_booked },
          { key: 'booked', label: 'All bookings', value: data.visits.booked },
        ]} onPick={(key) => key === 'visited' && onDrill({ visit_status: 'done' })} />
        <Bars title="Closed Lost analysis" note="Why leads were lost" rows={data.lost_reasons.map((r) => ({ key: r.reason, label: r.reason, value: r.leads }))} onPick={() => onDrill({ segment: 'lost' })} />
        <Bars title="Follow-up performance" rows={[
          { key: 'planned', label: 'Follow-up planned', value: f.planned },
          { key: 'overdue', label: 'Follow-up overdue', value: f.overdue },
          { key: 'none', label: 'No follow-up set', value: f.none },
          { key: 'on_time', label: 'Tasks done in time', value: f.tasks_on_time },
          { key: 'late', label: 'Tasks done late', value: f.tasks_late },
          { key: 'open_late', label: 'Tasks overdue', value: f.tasks_overdue },
        ]} onPick={(key) => { if (key === 'overdue') onDrill({ segment: 'overdue' }); else if (key === 'open_late') onOpenTasks(); }} />
      </div>
    </div>
  );
}
