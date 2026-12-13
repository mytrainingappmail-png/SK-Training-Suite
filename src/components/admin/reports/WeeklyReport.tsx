// Reports -> Weekly report: who learnt what in a week, who did nothing, and what is overdue. Can be shared on WhatsApp.

import { useEffect, useMemo, useState } from 'react';
import { getCurrentUser } from '../../../services/auth/session';
import { loadPendingTestsData } from '../../../repositories/pendingTests/pendingTestsRepository';
import { buildPendingRows } from '../../../services/pendingTests/pendingTestsService';
import { loadWeekActivity, loadWeekPeople } from '../../../repositories/weeklyReport/weeklyReportRepository';
import { buildWeekRows, weekEnd, weekLabel, weekStart, weekSummaryText, weekTotals, type WeekRow } from '../../../services/weeklyReport/weeklyReportService';
import { csvEscape, downloadCsvFile } from '../../../services/quiz/quizCsvService';
import { readCountryCode, whatsappLink, whatsappNumber } from '../../../utils/whatsapp';

export default function WeeklyReport() {
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<WeekRow[]>([]);
  const [mobiles, setMobiles] = useState(new Map<string, string>());
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [branch, setBranch] = useState('');
  const [idleOnly, setIdleOnly] = useState(false);
  const start = useMemo(() => weekStart(offset), [offset]);
  const loading = loadedFor !== offset && !error;

  useEffect(() => {
    let alive = true;
    const user = getCurrentUser();
    (async () => {
      if (!user) throw new Error('Please log in again.');
      const [people, activity, pending] = await Promise.all([
        loadWeekPeople(user.companyId),
        loadWeekActivity(start, weekEnd(start)),
        loadPendingTestsData().then((d) => buildPendingRows(d)),
      ]);
      if (!alive) return;
      setRows(buildWeekRows(people, activity, pending, start));
      setMobiles(new Map(people.map((p) => [p.id, p.mobile])));
      setError('');
      setLoadedFor(offset);
    })().catch((e: Error) => { if (alive) setError(e.message || 'Could not load the report.'); });
    return () => { alive = false; };
  }, [offset, start]);

  const branches = useMemo(() => Array.from(new Set(rows.map((r) => r.branch).filter(Boolean))).sort(), [rows]);
  const inBranch = rows.filter((r) => !branch || r.branch === branch);
  const shown = inBranch.filter((r) => !idleOnly || r.activeDays === 0);
  const totals = weekTotals(inBranch);
  const label = weekLabel(start);

  function exportCsv() {
    const head = ['Employee', 'Code', 'Branch', 'Active days', 'Lessons', 'Pages', 'Test attempts', 'Tests passed', 'Certificates', 'Pending tests', 'Overdue'];
    const lines = shown.map((r) => [r.name, r.code, r.branch, ...[r.activeDays, r.lessons, r.pages, r.attempts, r.passed, r.certificates, r.pending, r.overdue].map(String)]);
    downloadCsvFile(`weekly-report-${start.toLocaleDateString('en-CA')}.csv`, [head, ...lines].map((l) => l.map(csvEscape).join(',')).join('\r\n'));
  }

  const TILES: [string, string][] = [
    ['Active', `${totals.active} of ${totals.people}`],
    ['Lessons & pages', String(totals.learned)],
    ['Tests passed', String(totals.passed)],
    ['Certificates', String(totals.certificates)],
    ['Overdue tests', String(totals.overdue)],
  ];
  const button = 'rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40';

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { setError(''); setOffset(offset - 1); }} className={button}>← Previous</button>
        <p className="px-1 text-sm font-bold text-slate-800">{offset === 0 ? 'This week' : offset === -1 ? 'Last week' : 'Week'} · {label}</p>
        <button type="button" onClick={() => { setError(''); setOffset(offset + 1); }} disabled={offset >= 0} className={button}>Next →</button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading && <p className="py-10 text-center text-sm text-slate-400">Loading…</p>}

      {!loading && !error && <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {TILES.map(([name, value]) => (
            <div key={name} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</p>
              <p className={`mt-1 text-2xl font-bold ${name === 'Overdue tests' && totals.overdue > 0 ? 'text-rose-600' : 'text-slate-800'}`}>{value}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {branches.length > 1 && (
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="">All branches</option>{branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
          <button type="button" onClick={() => setIdleOnly(!idleOnly)} className={`${button} ${idleOnly ? 'border-indigo-300 bg-indigo-50' : ''}`}>No activity only</button>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className={button}>Export CSV</button>
          <a href={whatsappLink(null, weekSummaryText(inBranch, label))} target="_blank" rel="noreferrer" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">💬 Share on WhatsApp</a>
        </div>

        {shown.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">No one matches this filter.</p> : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {shown.map((r) => {
              const number = whatsappNumber(mobiles.get(r.id), readCountryCode());
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-semibold text-slate-800">{r.name}</p>
                    <p className="text-xs text-slate-400">{r.code}{r.branch ? ` · ${r.branch}` : ''}</p>
                  </div>
                  {r.activeDays === 0
                    ? <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">No activity</span>
                    : <p className="text-xs text-slate-600">{r.activeDays} day{r.activeDays > 1 ? 's' : ''} active · {r.lessons + r.pages} lessons/pages · {r.passed} passed · {r.certificates} certificates</p>}
                  <p className={`text-xs ${r.overdue ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{r.pending} pending{r.overdue ? ` · ${r.overdue} overdue` : ''}</p>
                  {number && <a href={whatsappLink(number, `Hi ${r.name.split(' ')[0]},\n\n`)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-emerald-700 hover:underline">WhatsApp</a>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-slate-400">Counts lessons, induction and project pages, tests and certificates. Live Quiz scores are in the Live Quiz reports.</p>
      </>}
    </div>
  );
}
