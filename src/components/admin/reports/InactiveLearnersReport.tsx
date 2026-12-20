// Reports -> Who is behind: for every active employee, the last day they learned anything (read, finished a lesson, took a
// test, did Induction or Projects, practised) and on how many of the last 30 days. Tick people and remind them in their
// notification bell, or message them on WhatsApp. Only a company administrator can open this (the database checks too).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadTeamActivity } from '../../../services/engagement/engagementService';
import { addDays } from '../../../services/engagement/streakMath';
import { employeeService } from '../../../services/employee/employeeService';
import { branchService } from '../../../services/branch/branchService';
import { sendLearningNudge } from '../../../services/notification/notificationService';
import { getCurrentUser } from '../../../services/auth/session';
import { csvEscape, downloadCsvFile } from '../../../services/quiz/quizCsvService';
import { readCountryCode, saveCountryCode, whatsappLink, whatsappNumber } from '../../../utils/whatsapp';

interface Row { id: string; name: string; code: string; branch: string; mobile: string; lastActive: string | null; activeDays: number; daysAgo: number | null }
type Filter = 'behind3' | 'behind7' | 'behind14' | 'never' | 'all';

const FILTERS: [Filter, string][] = [['behind3', 'No activity for 3+ days'], ['behind7', '7+ days'], ['behind14', '14+ days'], ['never', 'Never started'], ['all', 'Everyone']];
const SUGGESTED = { title: 'Time to learn', message: 'We have not seen you learn for a few days. Please open RealTrainer and finish one small lesson today.' };

function dayNo(day: string): number { const [y, m, d] = day.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86_400_000); }

export default function InactiveLearnersReport() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<Filter>('behind7');
  const [branch, setBranch] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [composing, setComposing] = useState<Row[] | null>(null);
  const [title, setTitle] = useState(SUGGESTED.title);
  const [message, setMessage] = useState(SUGGESTED.message);
  const [sending, setSending] = useState(false);
  const [countryCode, setCountryCode] = useState(readCountryCode);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [{ rows: activity, today }, employees, branches] = await Promise.all([loadTeamActivity(30), employeeService.getAll(), branchService.getAll().catch(() => [])]);
      const branchName = new Map(branches.map((b) => [b.id, b.branch_name ?? '']));
      const byId = new Map(activity.map((a) => [a.employeeId, a]));
      const t = dayNo(today);
      setRows(employees.filter((e) => e.active).map((e) => {
        const a = byId.get(e.id);
        return {
          id: e.id, name: `${e.first_name} ${e.last_name ?? ''}`.trim(), code: e.employee_code, branch: branchName.get(e.branch_id) ?? '', mobile: e.mobile ?? '',
          lastActive: a?.lastActive ?? null, activeDays: a?.activeDays ?? 0, daysAgo: a?.lastActive ? t - dayNo(a.lastActive) : null,
        };
      }).sort((x, y) => (y.daysAgo ?? 9999) - (x.daysAgo ?? 9999)));
      setPicked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the learning activity.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const branches = useMemo(() => Array.from(new Set(rows.map((r) => r.branch).filter(Boolean))).sort(), [rows]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (filter === 'all' || (filter === 'never' ? r.lastActive === null : r.lastActive === null || (r.daysAgo ?? 0) >= (filter === 'behind3' ? 3 : filter === 'behind7' ? 7 : 14))) &&
      (!branch || r.branch === branch) &&
      (!q || `${r.name} ${r.code} ${r.branch}`.toLowerCase().includes(q)));
  }, [rows, filter, branch, search]);

  const counts = useMemo(() => ({
    d3: rows.filter((r) => r.lastActive === null || (r.daysAgo ?? 0) >= 3).length,
    d7: rows.filter((r) => r.lastActive === null || (r.daysAgo ?? 0) >= 7).length,
    never: rows.filter((r) => r.lastActive === null).length,
    activeToday: rows.filter((r) => r.daysAgo === 0).length,
  }), [rows]);

  const allPicked = shown.length > 0 && shown.every((r) => picked.has(r.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function lastText(r: Row): string {
    if (r.daysAgo === null) return 'Never';
    return r.daysAgo === 0 ? 'Today' : r.daysAgo === 1 ? 'Yesterday' : `${r.daysAgo} days ago`;
  }

  async function send() {
    const user = getCurrentUser();
    if (!composing || !user) { setError('Please log in again to send reminders.'); return; }
    if (!title.trim() || !message.trim()) { setError('Write a title and a message first.'); return; }
    setSending(true); setError('');
    try {
      const n = await sendLearningNudge(user.companyId, user.id, `${user.firstName} ${user.lastName}`.trim(), title, message, composing.map((r) => r.id));
      setComposing(null); setPicked(new Set());
      setNotice(`Reminder sent to ${n} ${n === 1 ? 'person' : 'people'}. They will see it in their notification bell.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the reminder.'); }
    finally { setSending(false); }
  }

  function exportCsv() {
    const head = ['Employee', 'Code', 'Branch', 'Last learned', 'Days since', 'Days active (last 30)'];
    const lines = shown.map((r) => [r.name, r.code, r.branch, r.lastActive ?? '', r.daysAgo === null ? '' : String(r.daysAgo), String(r.activeDays)]);
    downloadCsvFile(`who-is-behind-${addDays(new Date().toISOString().slice(0, 10), 0)}.csv`, [head, ...lines].map((l) => l.map(csvEscape).join(',')).join('\r\n'));
  }

  return (
    <div className="space-y-5 p-6">
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{notice}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Learned today', counts.activeToday, 'text-emerald-600'], ['No activity 3+ days', counts.d3, counts.d3 > 0 ? 'text-amber-600' : 'text-slate-800'], ['No activity 7+ days', counts.d7, counts.d7 > 0 ? 'text-rose-600' : 'text-slate-800'], ['Never started', counts.never, 'text-slate-800']] as const).map(([label, n, cls]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`mt-1 text-3xl font-bold ${cls}`}>{n}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Show">
          {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {branches.length > 1 && (
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Branch">
            <option value="">All branches</option>{branches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        )}
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee, code or branch…" className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-yellow-400 focus:bg-white" />
        <button type="button" onClick={() => void load()} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Refresh</button>
        <button type="button" onClick={exportCsv} disabled={shown.length === 0} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Export CSV</button>
        <button type="button" disabled={picked.size === 0} onClick={() => { setTitle(SUGGESTED.title); setMessage(SUGGESTED.message); setNotice(''); setComposing(rows.filter((r) => picked.has(r.id))); }}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">🔔 Remind {picked.size > 0 ? `${picked.size} selected` : 'selected'}</button>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500" title="Put in front of 10-digit mobile numbers for WhatsApp">
          WhatsApp code +
          <input value={countryCode} inputMode="numeric" maxLength={4} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCountryCode(v); saveCountryCode(v); }} className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-normal" />
        </label>
      </div>

      {loading ? <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        : shown.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">{rows.length === 0 ? 'No active employees yet.' : 'No one matches this filter. 🎉'}</p>
        : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-10 px-4 py-3"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((r) => r.id)))} aria-label="Select all shown" /></th>
                  <th className="px-4 py-3">Employee</th><th className="px-4 py-3">Last learned</th><th className="px-4 py-3">Active days (last 30)</th><th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => {
                  const number = whatsappNumber(r.mobile, countryCode);
                  const text = `Hi ${r.name.split(' ')[0]},\n\n${message}`;
                  const stale = r.lastActive === null || (r.daysAgo ?? 0) >= 7;
                  return (
                    <tr key={r.id} className={picked.has(r.id) ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-3"><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.name}`} /></td>
                      <td className="px-4 py-3"><p className="font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-400">{r.code}{r.branch ? ` · ${r.branch}` : ''}</p></td>
                      <td className="px-4 py-3"><span className={stale ? 'font-semibold text-rose-600' : 'text-slate-700'}>{lastText(r)}</span></td>
                      <td className="px-4 py-3 text-slate-700">{r.activeDays}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button type="button" onClick={() => { setTitle(SUGGESTED.title); setMessage(SUGGESTED.message); setNotice(''); setComposing([r]); }} className="text-xs font-semibold text-indigo-600 hover:underline">Remind</button>
                        {number
                          ? <a href={whatsappLink(number, text)} target="_blank" rel="noreferrer" className="ml-3 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700">WhatsApp</a>
                          : <span className="ml-3 text-xs text-slate-400" title="Add this person's mobile number in Employees">No mobile</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      {composing && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-bold text-slate-900">🔔 Send a reminder</h3>
              <p className="text-xs text-slate-500">To {composing.length} {composing.length === 1 ? 'person' : 'people'}. It shows in their notification bell.</p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <label className="block text-xs font-semibold text-slate-600">Title
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-600">Message
                <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button type="button" onClick={() => setComposing(null)} disabled={sending} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-white">Cancel</button>
              <button type="button" onClick={() => void send()} disabled={sending || !title.trim() || !message.trim()} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{sending ? 'Sending…' : 'Send reminder'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
