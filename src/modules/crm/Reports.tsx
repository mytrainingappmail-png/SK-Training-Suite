// Report centre: filter, look, open a lead, download. The database only returns leads this person may see.

import { useEffect, useMemo, useState } from 'react';
import { listReportLeads, logExport } from '../../repositories/crm/crmRepository';
import { downloadCsvFile } from '../../services/quiz/quizCsvService';
import type { CrmAccess, CrmLead, CrmOption, CrmPerson, CrmSettings, CrmStage, PersonOrg, ReportFilters } from '../../types/crm';
import { EMPTY_FILTERS, EXPORT_HEAD, exportRows, reportHtml, toCsv, toPayload } from '../../utils/crmReport';
import { ACTIVITY_LABELS } from '../../utils/crmWork';
import { ScoreChip } from './chips';
import { printHtml } from './printHtml';
import { budget, card, dateTime, day, errorBox, errorText, field, ghost, label, overdue } from './ui';

const PAGE = 25;
const MOST_ROWS = 10000;
const SEGMENTS: Record<string, string> = {
  new_today: 'New today', assigned: 'Assigned', contacted: 'Contacted', qualified: 'Qualified', meetings: 'Meetings scheduled', vc: 'VC meetings',
  site_visits: 'Site visits', revisits: 'Revisit scheduled', negotiation: 'Negotiation', won: 'Closed Won', lost: 'Closed Lost', overdue: 'Overdue follow-ups',
  pending_tasks: 'With pending tasks',
};

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  org: PersonOrg[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
  filters: ReportFilters;
  onFilters: (f: ReportFilters) => void;
  onOpenLead: (id: string) => void;
  version: number;
}

export default function Reports({ access, people, org, stages, options, settings, filters, onFilters, onOpenLead, version }: Props) {
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<CrmLead[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const isAdmin = access.role === 'admin';
  const team = isAdmin || access.has_team;
  const mayExport = isAdmin || settings.export_role === 'everyone' || (settings.export_role === 'team_leader' && access.has_team);
  const payload = useMemo(() => JSON.stringify(toPayload(filters, people, org)), [filters, people, org]);

  useEffect(() => {
    listReportLeads(JSON.parse(payload), page * PAGE, page * PAGE + PAGE - 1)
      .then((r) => { setRows(r.rows); setTotal(r.total); setError(''); })
      .catch((e) => setError(errorText(e)));
  }, [payload, page, version]);

  const set = (key: keyof ReportFilters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { onFilters({ ...filters, [key]: e.target.value }); setPage(0); };
  const nameOf = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? (id === access.employee_id ? 'You' : 'Someone') : 'Unassigned');
  const stageOf = (id: string) => stages.find((s) => s.id === id);
  const distinct = (values: (string | null | undefined)[]) => [...new Set(values.filter(Boolean) as string[])].sort();

  async function download(format: 'xlsx' | 'csv' | 'pdf') {
    setBusy(true);
    setError('');
    try {
      const all: CrmLead[] = [];
      for (let from = 0; from < Math.min(total, MOST_ROWS); from += 1000) {
        all.push(...(await listReportLeads(JSON.parse(payload), from, from + 999)).rows);
      }
      // recorded first; the database refuses here if this person may not export
      await logExport(format, all.length, JSON.parse(payload));
      const table = exportRows(all, stages, people);
      const name = `crm-report-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'csv') downloadCsvFile(`${name}.csv`, toCsv([EXPORT_HEAD, ...table]));
      else if (format === 'pdf') printHtml(reportHtml(`Lead report - ${day(new Date().toISOString())} (${all.length} leads)`, table));
      else {
        const { default: writeXlsxFile } = await import('write-excel-file/browser');
        const head = EXPORT_HEAD.map((v) => ({ value: v, fontWeight: 'bold' as const, backgroundColor: '#1E3A5F', color: '#FFFFFF' }));
        await writeXlsxFile([head, ...table.map((r) => r.map((v) => ({ value: v })))], { columns: EXPORT_HEAD.map(() => ({ width: 18 })) }).toFile(`${name}.xlsx`);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const box = (key: keyof ReportFilters, text: string, choices: [string, string][]) => (
    <div>
      <span className={label}>{text}</span>
      <select className={field} value={filters[key]} onChange={set(key)}>
        <option value="">Any</option>
        {choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </div>
  );
  const input = (key: keyof ReportFilters, text: string, type = 'text') => (
    <div>
      <span className={label}>{text}</span>
      <input type={type} className={field} value={filters[key]} onChange={set(key)} />
    </div>
  );
  const same = (list: string[]): [string, string][] => list.map((v) => [v, v]);

  return (
    <div className="space-y-3">
      <div className={card}>
        {filters.segment && (
          <p className="mb-2 text-sm font-semibold text-blue-700">
            Showing: {SEGMENTS[filters.segment] ?? filters.segment}
            <button type="button" className="ml-2 text-slate-500 underline" onClick={() => onFilters({ ...filters, segment: '' })}>remove</button>
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {input('created_from', 'Created from', 'date')}
          {input('created_to', 'Created to', 'date')}
          {box('stage_id', 'Lead status', stages.map((s) => [s.id, s.name]))}
          {box('source', 'Lead source', same(distinct(options.filter((o) => o.kind === 'source').map((o) => o.label))))}
          {team && box('employee', 'Employee', people.filter((p) => p.crm_role).map((p) => [p.id, p.name]))}
          {box('outcome', 'Won / Lost', [['open', 'Open'], ['won', 'Closed Won'], ['lost', 'Closed Lost'], ['dropped', 'Not interested / invalid']])}
          {input('project', 'Project')}
          {input('location', 'Customer location')}
          {showAll && (
            <>
              {team && box('team_leader', 'Team leader', same(distinct(people.map((p) => p.manager_name))))}
              {isAdmin && box('branch', 'Branch', same(distinct(people.map((p) => p.branch_name))))}
              {isAdmin && box('department', 'Department', same(distinct(org.map((o) => o.department))))}
              {isAdmin && box('designation', 'Designation', same(distinct(org.map((o) => o.designation))))}
              {input('campaign', 'Campaign')}
              {input('budget_min', 'Budget from', 'number')}
              {input('budget_max', 'Budget to', 'number')}
              {input('follow_from', 'Follow-up from', 'date')}
              {input('follow_to', 'Follow-up to', 'date')}
              {box('activity_type', 'Activity done', Object.entries(ACTIVITY_LABELS))}
              {box('visit_status', 'Site visit', [['scheduled', 'Scheduled'], ['done', 'Done'], ['none', 'None']])}
              {box('meeting_status', 'Meeting (F2F / VC)', [['scheduled', 'Scheduled'], ['done', 'Done'], ['none', 'None']])}
              {input('age_min', 'Lead age from (days)', 'number')}
              {input('age_max', 'Lead age to (days)', 'number')}
              {box('intent', 'Lead intent', [['high', 'High (80-100)'], ['medium', 'Medium (60-79)'], ['low', 'Low (40-59)'], ['cold', 'Cold (below 40)']])}
              {box('segment', 'Special list', Object.entries(SEGMENTS))}
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={ghost} onClick={() => setShowAll(!showAll)}>{showAll ? 'Fewer filters' : 'More filters'}</button>
          <button type="button" className={ghost} onClick={() => { onFilters(EMPTY_FILTERS); setPage(0); }}>Clear</button>
          {mayExport && (['xlsx', 'csv', 'pdf'] as const).map((f) => (
            <button key={f} type="button" className={ghost} disabled={busy || total === 0} onClick={() => void download(f)}>
              {f === 'xlsx' ? 'Excel' : f === 'csv' ? 'CSV' : 'PDF / Print'}
            </button>
          ))}
        </div>
      </div>

      {error && <p className={errorBox}>{error}</p>}
      <p className="text-sm font-semibold text-slate-700">{total} {total === 1 ? 'lead' : 'leads'}</p>

      <ul className="space-y-2 lg:hidden">
        {rows.map((l) => (
          <li key={l.id}>
            <button type="button" className={`${card} w-full text-left`} onClick={() => onOpenLead(l.id)}>
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate font-semibold text-slate-900">{l.name}</span>
                <ScoreChip score={l.score} />
              </span>
              <span className="block text-sm text-slate-600">{stageOf(l.stage_id)?.name} - {nameOf(l.owner_id)}</span>
              <span className="block text-xs text-slate-400">{l.lead_no} - {l.source} - {day(l.created_at)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={`${card} hidden overflow-x-auto !p-0 lg:block`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Customer', 'Stage', 'Score', 'Assigned to', 'Source / Project', 'Budget', 'Follow-up', 'Created'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((l) => (
              <tr key={l.id} className="cursor-pointer hover:bg-blue-50" onClick={() => onOpenLead(l.id)}>
                <td className="px-3 py-2"><button type="button" className="text-left font-semibold text-slate-900">{l.name}</button><p className="text-xs text-slate-500">{l.mobile} - {l.lead_no}</p></td>
                <td className="px-3 py-2 text-slate-700">{stageOf(l.stage_id)?.name}</td>
                <td className="px-3 py-2"><ScoreChip score={l.score} /></td>
                <td className="px-3 py-2 text-slate-600">{nameOf(l.owner_id)}</td>
                <td className="px-3 py-2 text-slate-600">{[l.source, l.project].filter(Boolean).join(' - ')}</td>
                <td className="px-3 py-2 text-slate-600">{budget(l.budget_min, l.budget_max)}</td>
                <td className={`px-3 py-2 ${overdue(l.next_follow_up_at) ? 'font-semibold text-red-600' : 'text-slate-600'}`}>{dateTime(l.next_follow_up_at)}</td>
                <td className="px-3 py-2 text-slate-500">{day(l.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > PAGE && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>{page * PAGE + 1}-{page * PAGE + rows.length} of {total}</span>
          <span className="flex gap-2">
            <button type="button" className={ghost} disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button type="button" className={ghost} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
          </span>
        </div>
      )}
    </div>
  );
}
