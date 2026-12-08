// Platform owner only: how much database and file space is used, how much is left, what is using it, and the alarm settings.

import { useEffect, useState } from 'react';
import { formatBytes, meters } from '../../services/serverSpace/serverSpace';
import type { Meter, ServerLimits, ServerUsage } from '../../services/serverSpace/serverSpace';
import { loadServerSpace, saveServerLimits, sendTestAlert } from '../../services/serverSpace/serverSpaceService';

const INPUT = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500';
const TONE = [
  { bar: 'bg-emerald-500', box: 'border-slate-200 bg-white', text: 'text-emerald-700', word: 'Fine' },
  { bar: 'bg-amber-500', box: 'border-amber-300 bg-amber-50', text: 'text-amber-700', word: 'Getting full' },
  { bar: 'bg-red-600', box: 'border-red-300 bg-red-50', text: 'text-red-700', word: 'Almost full' },
];

function Gauge({ m }: { m: Meter }) {
  const t = TONE[m.level];
  return (
    <div className={`rounded-2xl border p-5 ${t.box}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-800">{m.label}</p>
        <span className={`rounded-full bg-white px-2.5 py-0.5 text-xs font-bold ${t.text}`}>{m.level > 0 ? '⚠️ ' : ''}{t.word}</span>
      </div>
      <p className={`mt-2 text-3xl font-black ${t.text}`}>{m.percent}%</p>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={m.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, m.percent)}>
        <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.min(100, Math.max(1, m.percent))}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-600">Used <b>{formatBytes(m.usedBytes)}</b> of {formatBytes(m.limitBytes)} · Left <b>{formatBytes(m.leftBytes)}</b></p>
    </div>
  );
}

export default function ServerSpace() {
  const [usage, setUsage] = useState<ServerUsage | null>(null);
  const [saved, setSaved] = useState<ServerLimits | null>(null);
  const [draft, setDraft] = useState<ServerLimits | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  function refresh() {
    setError('');
    loadServerSpace()
      .then(({ usage: u, limits }) => { setUsage(u); setSaved(limits); setDraft(limits); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }
  useEffect(refresh, []);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError('');
    setNote('');
    try { setNote(await action()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  const save = () => run(async () => {
    if (!draft) return '';
    if (draft.warn_percent >= draft.critical_percent) throw new Error('The warning level must be lower than the alarm level.');
    await saveServerLimits(draft);
    refresh();
    return 'Saved.';
  });

  const number = (key: 'database_limit_mb' | 'files_limit_mb' | 'warn_percent' | 'critical_percent', label: string) => draft && (
    <label className="text-xs font-semibold text-slate-600">{label}
      <input type="number" min={1} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: Math.round(Number(e.target.value)) })} className={INPUT} />
    </label>
  );

  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <div className="space-y-5 p-3 sm:p-5 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 p-5 text-white shadow-lg">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">🗄️ Server Space</h2>
          <p className="mt-1 text-sm text-slate-300">How much space your whole platform (all companies) is using, and how much is left. Only you see this.</p>
        </div>
        <button type="button" onClick={refresh} className="rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20">↻ Check again</button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!usage && !error && <p className="text-sm text-slate-500">Measuring…</p>}

      {usage && saved && (
        <>
          <div className="grid gap-4 md:grid-cols-2">{meters(usage, saved).map((m) => <Gauge key={m.label} m={m} />)}</div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm font-bold text-slate-800">What the files are ({usage.files_count.toLocaleString('en-IN')} files)</p>
              {usage.buckets.map((b) => (
                <p key={b.name} className="mt-2 flex justify-between gap-3 border-b border-slate-100 pb-1 text-sm text-slate-600"><span className="min-w-0 truncate">{b.name}</span><b>{formatBytes(b.bytes)}</b></p>
              ))}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm font-bold text-slate-800">Biggest parts of the database</p>
              {usage.tables.map((t) => (
                <p key={t.name} className="mt-2 flex justify-between gap-3 border-b border-slate-100 pb-1 text-sm text-slate-600"><span className="min-w-0 truncate">{t.name}</span><b>{formatBytes(t.bytes)}</b></p>
              ))}
            </div>
          </div>
        </>
      )}

      {draft && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-bold text-slate-800">Your plan limits and the alarm</p>
          <p className="mt-1 text-xs text-slate-500">Put the limits of your Supabase plan here (free plan: 500 MB database and 1024 MB files). 1 GB = 1024 MB.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {number('database_limit_mb', 'Database limit (MB)')}
            {number('files_limit_mb', 'Files limit (MB)')}
            {number('warn_percent', 'Warn me at (% full)')}
            {number('critical_percent', 'Alarm at (% full)')}
          </div>
          <label className="mt-3 block max-w-md text-xs font-semibold text-slate-600">Email me the alarm at
            <input type="email" value={draft.alert_email} onChange={(e) => setDraft({ ...draft, alert_email: e.target.value })} placeholder="you@example.com" className={INPUT} />
          </label>
          <p className="mt-1 text-xs text-slate-500">Checked every morning. A red / yellow strip also appears at the top of your app. Leave the email empty for the strip only.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || !changed} onClick={() => void save()} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-40">Save</button>
            <button type="button" disabled={busy || changed || !saved?.alert_email} onClick={() => void run(sendTestAlert)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">Send test email</button>
            {note && <span className="text-sm font-semibold text-emerald-700">{note}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
