// Reports -> Ratings: what employees think of the training. Average stars for every lesson, Induction day and Project that
// has been rated (lowest first, so the weak spots show up), and the comments people wrote.

import { Fragment, useEffect, useMemo, useState } from 'react';
import { loadAllRatings } from '../../../services/engagement/engagementService';
import type { RatingKind, RatingRow } from '../../../services/engagement/engagementService';
import { csvEscape, downloadCsvFile } from '../../../services/quiz/quizCsvService';

const KIND_LABEL: Record<RatingKind, string> = { lesson: 'Lesson', induction_day: 'Induction day', project: 'Project', course: 'Course' };

interface Item { key: string; kind: RatingKind; title: string; count: number; avg: number; comments: { stars: number; text: string; at: string }[] }

function Stars({ value }: { value: number }) {
  return <span className="whitespace-nowrap text-amber-500" aria-label={`${value.toFixed(1)} out of 5`}>{'★'.repeat(Math.round(value))}<span className="text-slate-300">{'★'.repeat(5 - Math.round(value))}</span></span>;
}

export default function RatingsReport() {
  const [rows, setRows] = useState<RatingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<'all' | RatingKind>('all');
  const [open, setOpen] = useState('');

  useEffect(() => {
    let alive = true;
    loadAllRatings().then((r) => { if (alive) setRows(r); }).catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Could not load the ratings.'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const items = useMemo<Item[]>(() => {
    const map = new Map<string, Item>();
    for (const r of rows) {
      if (kind !== 'all' && r.kind !== kind) continue;
      const key = `${r.kind}:${r.item_id}`;
      const it = map.get(key) ?? { key, kind: r.kind, title: r.item_title || '(untitled)', count: 0, avg: 0, comments: [] };
      it.avg = (it.avg * it.count + r.stars) / (it.count + 1);
      it.count += 1;
      if (r.comment.trim()) it.comments.push({ stars: r.stars, text: r.comment.trim(), at: r.created_at });
      map.set(key, it);
    }
    return [...map.values()].sort((a, b) => a.avg - b.avg || b.count - a.count);
  }, [rows, kind]);

  const overall = rows.length ? rows.reduce((n, r) => n + r.stars, 0) / rows.length : 0;

  function exportCsv() {
    const head = ['Type', 'Title', 'Ratings', 'Average stars'];
    downloadCsvFile(`ratings-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...items.map((i) => [KIND_LABEL[i.kind], i.title, String(i.count), i.avg.toFixed(2)])].map((l) => l.map(csvEscape).join(',')).join('\r\n'));
  }

  return (
    <div className="space-y-5 p-6">
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ratings given</p><p className="mt-1 text-3xl font-bold text-slate-800">{rows.length}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Average</p><p className="mt-1 text-3xl font-bold text-slate-800">{rows.length ? overall.toFixed(1) : '—'} <span className="text-base"><Stars value={overall} /></span></p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Items rated</p><p className="mt-1 text-3xl font-bold text-slate-800">{new Set(rows.map((r) => `${r.kind}:${r.item_id}`)).size}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Type">
          <option value="all">Everything</option>{(Object.keys(KIND_LABEL) as RatingKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}s</option>)}
        </select>
        <button type="button" onClick={exportCsv} disabled={items.length === 0} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Export CSV</button>
        <span className="text-xs text-slate-400">Lowest rated first, so the parts that need work show at the top.</span>
      </div>
      {loading ? <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        : items.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">No ratings yet. Employees can rate a lesson, an Induction day or a Project after finishing it.</p>
        : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Title</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Stars</th><th className="px-4 py-3">Ratings</th><th className="px-4 py-3" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <Fragment key={i.key}>
                    <tr className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-800">{i.title}</td>
                      <td className="px-4 py-3 text-slate-600">{KIND_LABEL[i.kind]}</td>
                      <td className="px-4 py-3"><Stars value={i.avg} /> <span className="ml-1 text-slate-600">{i.avg.toFixed(1)}</span></td>
                      <td className="px-4 py-3 text-slate-600">{i.count}</td>
                      <td className="px-4 py-3 text-right">{i.comments.length > 0 && <button type="button" onClick={() => setOpen(open === i.key ? '' : i.key)} className="text-xs font-semibold text-indigo-600 hover:underline">{open === i.key ? 'Hide' : `${i.comments.length} comment${i.comments.length > 1 ? 's' : ''}`}</button>}</td>
                    </tr>
                    {open === i.key && (
                      <tr key={`${i.key}-c`}><td colSpan={5} className="bg-slate-50 px-4 py-3">
                        <ul className="space-y-1.5">{i.comments.map((c, n) => <li key={n} className="text-sm text-slate-700"><Stars value={c.stars} /> <span className="ml-1">{c.text}</span> <span className="text-xs text-slate-400">· {c.at.slice(0, 10)}</span></li>)}</ul>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}
