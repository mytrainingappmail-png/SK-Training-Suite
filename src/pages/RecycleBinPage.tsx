import { useEffect, useState } from 'react';
import SectionHeroBanner from '../components/learning/SectionHeroBanner';
import { usePlatformOwner } from '../components/shared/usePlatformOwner';
import { deleteItemForever, listBin, restoreItem, type BinItem } from '../repositories/recycleBin/recycleBinRepository';

const KIND: Record<string, string> = {
  courses: 'Course', modules: 'Module', lessons: 'Lesson', assessments: 'Test', question_bank: 'Question', learning_paths: 'Learning path',
  induction_days: 'Induction day', induction_day_sections: 'Induction card', real_estate_projects: 'Project', real_estate_project_sections: 'Project section',
  real_estate_project_categories: 'Project category', real_estate_project_brochures: 'Brochure', scripts: 'Script', help_articles: 'Help article',
  brainstorming_items: 'Brainstorming item', email_templates: 'Email template', market_data_entries: 'Market data', video_subjects: 'Video subject',
  library_videos: 'Video', employee_of_the_month: 'Employee of the month', course_categories: 'Course category',
};

const daysLeft = (expires: string) => Math.max(0, Math.ceil((new Date(expires).getTime() - Date.now()) / 86400000));

export default function RecycleBinPage() {
  const owner = usePlatformOwner();
  const [items, setItems] = useState<BinItem[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');

  const load = () => listBin().then(setItems, (e: Error) => { setItems([]); setError(e.message); });
  useEffect(() => { void load(); }, []);

  async function run(item: BinItem, action: () => Promise<void>, message: string) {
    setBusy(item.id);
    setError('');
    setDone('');
    try {
      await action();
      setDone(message);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  function removeForever(item: BinItem) {
    if (!window.confirm(`Delete "${item.title}" permanently? It cannot be brought back.`)) return;
    void run(item, () => deleteItemForever(item.id), `"${item.title}" was deleted permanently.`);
  }

  return (
    <div className="space-y-5">
      <SectionHeroBanner title="Recycle Bin" subtitle="Deleted content stays here for 30 days. Restore it, or delete it permanently." />
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      {done && <p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{done}</p>}
      {items === null && <p className="text-sm text-slate-500">Loading…</p>}
      {items !== null && items.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {owner ? 'The bin is empty.' : 'The Recycle Bin is for the platform owner.'}
        </p>
      )}
      <ul className="space-y-2">
        {(items ?? []).map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="min-w-0 flex-1 basis-52">
              <p className="truncate text-sm font-bold text-slate-800">{item.title}</p>
              <p className="text-xs text-slate-500">{KIND[item.kind] ?? item.kind} · Deleted {new Date(item.deleted_at).toLocaleString()} · {daysLeft(item.expires_at)} days left</p>
            </div>
            <button type="button" disabled={!!busy} onClick={() => void run(item, () => restoreItem(item.id), `"${item.title}" is back.`)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">↩ Restore</button>
            <button type="button" disabled={!!busy} onClick={() => removeForever(item)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600 disabled:opacity-50">Delete forever</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
