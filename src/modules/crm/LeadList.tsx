import { PendingChip, ScoreChip } from './chips';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { assignLeads, getStageCounts, listLeads } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLead, CrmOption, CrmPerson, CrmSettings, CrmStage, LeadQuery } from '../../types/crm';
import LeadDetail from './LeadDetail';
import LeadForm from './LeadForm';
import PeoplePicker from './PeoplePicker';
import { budget, card, dateTime, day, errorBox, errorText, field, ghost, overdue, primary } from './ui';
import { replyDue } from '../../utils/crmSignals';
import ReplyBadge from './ReplyBadge';
import { useNow, useReplyHours } from './useLive';

type Scope = 'all' | 'mine' | 'team' | 'unassigned';
const PAGE_SIZE = 25;

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
}

export default function LeadList({ access, people, stages, options, settings }: Props) {
  const isAdmin = access.role === 'admin';
  const [scope, setScope] = useState<Scope>(isAdmin ? 'all' : 'mine');
  const [ownerId, setOwnerId] = useState('');
  const [search, setSearch] = useState('');
  const [searched, setSearched] = useState('');
  const [stageId, setStageId] = useState('');
  const [source, setSource] = useState('');
  const [followUp, setFollowUp] = useState<LeadQuery['followUp']>('');
  const [sort, setSort] = useState<LeadQuery['sort']>('created_at');
  const [archived, setArchived] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<CrmLead[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [assignTo, setAssignTo] = useState<string[]>([]);
  const [openId, setOpenId] = useState('');
  const [adding, setAdding] = useState(false);

  const team = useMemo(() => people.filter((p) => p.id !== access.employee_id), [people, access.employee_id]);
  const owners = useMemo<LeadQuery['owners']>(() => {
    if (scope === 'unassigned') return 'unassigned';
    if (scope === 'mine') return [access.employee_id];
    if (ownerId) return [ownerId];
    return scope === 'team' ? team.map((p) => p.id) : null;
  }, [scope, ownerId, team, access.employee_id]);

  useEffect(() => {
    const t = setTimeout(() => { setSearched(search); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, stageCounts] = await Promise.all([
        listLeads(access.company_id, { search: searched, stageId, source, owners, followUp, archived, sort, page, pageSize: PAGE_SIZE }),
        owners === 'unassigned' ? Promise.resolve({} as Record<string, number>) : getStageCounts(owners),
      ]);
      setRows(list.rows);
      setTotal(list.total);
      setCounts(stageCounts);
      setPicked([]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [access.company_id, searched, stageId, source, owners, followUp, archived, sort, page]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const stageOf = (id: string) => stages.find((s) => s.id === id);
  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? '-' : 'Unassigned');
  const now = useNow();
  const hours = useReplyHours(access.company_id);
  const dueOf = (l: CrmLead) => replyDue(l, stageOf(l.stage_id)?.outcome, hours);
  const canAssign = isAdmin || (access.has_team && settings.team_leader_can_reassign);
  const allPicked = rows.length > 0 && picked.length === rows.length;
  const pick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };

  async function assignPicked() {
    setError('');
    try {
      await assignLeads(picked, assignTo);
      setAssignTo([]);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  const scopes: { id: Scope; label: string }[] = isAdmin
    ? [{ id: 'all', label: 'All Leads' }, { id: 'mine', label: 'My Leads' }, { id: 'unassigned', label: 'Unassigned' }]
    : access.has_team
      ? [{ id: 'mine', label: 'My Leads' }, { id: 'team', label: 'Team Leads' }]
      : [];
  const ownerChoices = scope === 'team' ? team : scope === 'all' ? people.filter((p) => p.crm_role) : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {scopes.map((s) => (
          <button key={s.id} type="button" onClick={() => { setScope(s.id); setOwnerId(''); setPage(0); }}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${scope === s.id ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>
            {s.label}
          </button>
        ))}
        {isAdmin && <button type="button" className={`${primary} ml-auto`} onClick={() => setAdding(true)}>+ Add lead</button>}
      </div>

      {owners !== 'unassigned' && !archived && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => change(setStageId)('')}
            className={`shrink-0 rounded-xl border px-3 py-2 text-left ${stageId === '' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>
            <span className="block text-lg font-bold leading-none">{Object.values(counts).reduce((a, b) => a + b, 0)}</span>
            <span className="text-xs">All stages</span>
          </button>
          {stages.filter((s) => s.active).map((s) => (
            <button key={s.id} type="button" onClick={() => change(setStageId)(stageId === s.id ? '' : s.id)}
              style={{ borderTopColor: s.colour }}
              className={`shrink-0 rounded-xl border border-t-4 px-3 py-1.5 text-left ${stageId === s.id ? 'border-slate-900 bg-slate-100' : 'border-slate-200 bg-white'}`}>
              <span className="block text-lg font-bold leading-none text-slate-900">{counts[s.id] ?? 0}</span>
              <span className="whitespace-nowrap text-xs text-slate-600">{s.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className={`${card} grid gap-2 sm:grid-cols-2 lg:grid-cols-4`}>
        <div className="flex gap-2">
          <input className={field} placeholder="Search name, mobile, lead ID, city, project" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className={`${ghost} sm:hidden`} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>Filters</button>
        </div>
        {/* on phones the filters stay folded away so leads are visible at once */}
        <div className={`${showFilters ? 'grid gap-2' : 'hidden'} sm:contents`}>
        <select className={field} value={source} onChange={(e) => change(setSource)(e.target.value)}>
          <option value="">All sources</option>
          {options.filter((o) => o.kind === 'source').map((o) => <option key={o.id} value={o.label}>{o.label}</option>)}
        </select>
        <select className={field} value={followUp} onChange={(e) => change(setFollowUp)(e.target.value as LeadQuery['followUp'])}>
          <option value="">Any follow-up</option>
          <option value="overdue">Overdue follow-up</option>
          <option value="today">Follow-up today</option>
          <option value="none">No follow-up set</option>
        </select>
        <select className={field} value={sort} onChange={(e) => change(setSort)(e.target.value as LeadQuery['sort'])}>
          <option value="created_at">Newest first</option>
          <option value="next_follow_up_at">Follow-up date</option>
          <option value="name">Name A-Z</option>
          <option value="score">Highest score</option>
        </select>
        {ownerChoices.length > 0 && (
          <select className={field} value={ownerId} onChange={(e) => change(setOwnerId)(e.target.value)}>
            <option value="">Everyone</option>
            {ownerChoices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {isAdmin && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={archived} onChange={(e) => { change(setArchived)(e.target.checked); setStageId(''); }} /> Show archived
          </label>
        )}
        </div>
      </div>

      {error && <p className={errorBox}>{error}</p>}

      {canAssign && picked.length > 0 && !archived && (
        <div className={`${card} space-y-2 border-blue-300 bg-blue-50`}>
          <p className="text-sm font-semibold text-blue-900">{picked.length} lead(s) selected. Tick who gets them - several people share them in turn.</p>
          <PeoplePicker people={people.filter((p) => p.crm_role)} chosen={assignTo} onChange={setAssignTo} />
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={!assignTo.length} onClick={assignPicked}>Assign selected</button>
            <button type="button" className={ghost} onClick={() => setPicked([])}>Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading leads...</p>
      ) : rows.length === 0 ? (
        <div className={`${card} py-10 text-center`}>
          <p className="font-semibold text-slate-800">No leads found</p>
          <p className="text-sm text-slate-500">{isAdmin ? 'Add a lead, or upload a file from the Import tab.' : 'Leads assigned to you will show here.'}</p>
        </div>
      ) : (
        <>
          {/* phones: one card per lead */}
          <ul className="space-y-2 lg:hidden">
            {rows.map((l) => (
              <li key={l.id} className={`${card} flex items-start gap-3`}>
                {canAssign && <input type="checkbox" className="mt-1" aria-label={`Select ${l.name}`} checked={picked.includes(l.id)} onChange={() => pick(l.id)} />}
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenId(l.id)}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold text-slate-900">{l.name}</span>
                    <StageChip stage={stageOf(l.stage_id)} />
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-1"><ScoreChip score={l.score} />{l.lost_pending && <PendingChip />}<ReplyBadge due={dueOf(l)} now={now} /></span>
                  <span className="block text-sm text-slate-600">{l.mobile}{l.project ? ` - ${l.project}` : ''}</span>
                  <span className="block text-xs text-slate-400">{l.lead_no} - {nameOf(l.owner_id)}</span>
                  {l.next_follow_up_at && <span className={`block text-xs font-semibold ${overdue(l.next_follow_up_at) ? 'text-red-600' : 'text-slate-600'}`}>Follow-up: {dateTime(l.next_follow_up_at)}</span>}
                </button>
              </li>
            ))}
          </ul>

          <div className={`${card} hidden overflow-x-auto !p-0 lg:block`}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {canAssign && <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all" checked={allPicked} onChange={() => setPicked(allPicked ? [] : rows.map((r) => r.id))} /></th>}
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Requirement</th>
                  <th className="px-3 py-2">Stage</th>
                  <th className="px-3 py-2">Score</th>
                  <th className="px-3 py-2">Assigned to</th>
                  <th className="px-3 py-2">Follow-up</th>
                  <th className="px-3 py-2">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((l) => (
                  <tr key={l.id} className="cursor-pointer hover:bg-blue-50" onClick={() => setOpenId(l.id)}>
                    {canAssign && <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${l.name}`} checked={picked.includes(l.id)} onChange={() => pick(l.id)} /></td>}
                    <td className="px-3 py-2">
                      <button type="button" className="text-left font-semibold text-slate-900">{l.name}</button>
                      <p className="text-xs text-slate-500">{l.mobile} - {l.lead_no}</p>
                      <ReplyBadge due={dueOf(l)} now={now} />
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {[l.project, l.configuration].filter(Boolean).join(' - ')}
                      <p className="text-xs text-slate-400">{budget(l.budget_min, l.budget_max)}</p>
                    </td>
                    <td className="px-3 py-2"><StageChip stage={stageOf(l.stage_id)} />{l.lost_pending && <p className="mt-1"><PendingChip /></p>}</td>
                    <td className="px-3 py-2"><ScoreChip score={l.score} /></td>
                    <td className="px-3 py-2 text-slate-600">{nameOf(l.owner_id)}</td>
                    <td className={`px-3 py-2 ${overdue(l.next_follow_up_at) ? 'font-semibold text-red-600' : 'text-slate-600'}`}>{dateTime(l.next_follow_up_at)}</td>
                    <td className="px-3 py-2 text-slate-500">{day(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>{page * PAGE_SIZE + 1}-{page * PAGE_SIZE + rows.length} of {total}</span>
            <span className="flex gap-2">
              <button type="button" className={ghost} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <button type="button" className={ghost} disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Next</button>
            </span>
          </div>
        </>
      )}

      {openId && <LeadDetail leadId={openId} access={access} people={people} stages={stages} options={options} settings={settings} onClose={() => setOpenId('')} onChanged={load} />}
      {adding && <LeadForm lead={null} options={options} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); setOpenId(id); void load(); }} />}
    </div>
  );
}

function StageChip({ stage }: { stage?: CrmStage }) {
  if (!stage) return null;
  return <span className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: stage.colour }}>{stage.name}</span>;
}
