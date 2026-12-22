import { useCallback, useEffect, useMemo, useState } from 'react';
import { importLeadsPart, listFailedRows, listImportBatches } from '../../repositories/crm/crmRepository';
import { readWorkbook } from '../../services/quiz/finalExcelImport';
import { downloadCsvFile } from '../../services/quiz/quizCsvService';
import { LEAD_COLUMNS, buildRows, failedRowsCsv, guessMapping, previewProblems, templateCsv, type LeadKey } from '../../utils/crmImport';
import type { CrmPerson, ImportBatch, ImportResult } from '../../types/crm';
import PeoplePicker from './PeoplePicker';
import { card, dateTime, errorBox, errorText, field, ghost, label, primary } from './ui';

const PART = 500;
const MOST_ROWS = 10000;

export default function ImportLeads({ people }: { people: CrmPerson[] }) {
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState<unknown[][]>([]);
  const [mapping, setMapping] = useState<Record<LeadKey, number> | null>(null);
  const [assignTo, setAssignTo] = useState<string[]>([]);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [batches, setBatches] = useState<ImportBatch[]>([]);

  const loadBatches = useCallback(() => listImportBatches().then(setBatches).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void loadBatches(); }, [loadBatches]);

  const rows = useMemo(() => (mapping ? buildRows(sheet, mapping) : []), [sheet, mapping]);
  const problems = useMemo(() => previewProblems(rows), [rows]);
  const headings = (sheet[0] ?? []).map((h) => String(h ?? ''));
  const ready = !!mapping && mapping.name >= 0 && mapping.mobile >= 0 && rows.length > 0 && rows.length <= MOST_ROWS;

  async function choose(file: File | undefined) {
    if (!file) return;
    setError('');
    setResult(null);
    try {
      const data = (await readWorkbook(file))[0]?.data ?? [];
      if (data.length < 2) throw new Error('The file needs a heading row and at least one lead.');
      setFileName(file.name);
      setSheet(data);
      setMapping(guessMapping(data[0]));
    } catch (e) {
      setMapping(null);
      setError(e instanceof Error && e.message.startsWith('The file') ? e.message : 'This file could not be read. Use .xlsx or .csv.');
    }
  }

  async function run() {
    setBusy(true);
    setError('');
    setSent(0);
    let done: ImportResult | null = null;
    try {
      for (let i = 0; i < rows.length; i += PART) {
        done = await importLeadsPart(fileName, rows.slice(i, i + PART), assignTo, done?.batch_id ?? null);
        setSent(Math.min(i + PART, rows.length));
      }
      setResult(done);
      setMapping(null);
      setSheet([]);
    } catch (e) {
      setResult(done);
      setError(`${errorText(e)}${done ? ` The first ${done.total} rows were already imported; importing the same file again skips them as duplicates.` : ''}`);
    } finally {
      setBusy(false);
      void loadBatches();
    }
  }

  async function downloadFailed(batchId: string) {
    try {
      downloadCsvFile('leads-not-imported.csv', failedRowsCsv(await listFailedRows(batchId)));
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="space-y-4">
      <section className={card}>
        <h3 className="font-bold text-slate-900">Upload leads</h3>
        <p className="mb-3 text-sm text-slate-500">Excel (.xlsx) or CSV, first sheet, first row as headings. Name and mobile number are required.</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${primary} cursor-pointer`}>
            Choose file
            <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <button type="button" className={ghost} onClick={() => downloadCsvFile('lead-upload-sample.csv', templateCsv())}>Download sample file</button>
        </div>
        {error && <p className={`${errorBox} mt-3`}>{error}</p>}
      </section>

      {mapping && (
        <section className={`${card} space-y-4`}>
          <div>
            <h3 className="font-bold text-slate-900">{fileName}</h3>
            <p className="text-sm text-slate-500">{rows.length} leads in the file. Check which column fills each field.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {LEAD_COLUMNS.map((c) => (
              <div key={c.key}>
                <span className={label}>{c.label}{c.key === 'name' || c.key === 'mobile' ? ' *' : ''}</span>
                <select className={field} value={mapping[c.key]} onChange={(e) => setMapping({ ...mapping, [c.key]: Number(e.target.value) })}>
                  <option value={-1}>Not in file</option>
                  {headings.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>{LEAD_COLUMNS.filter((c) => mapping[c.key] >= 0).map((c) => <th key={c.key} className="whitespace-nowrap px-2 py-1.5">{c.label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>{LEAD_COLUMNS.filter((c) => mapping[c.key] >= 0).map((c) => <td key={c.key} className="max-w-[14rem] truncate px-2 py-1.5 text-slate-700">{r[c.key]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>

          {(problems.missingName > 0 || problems.badMobile > 0 || problems.repeated > 0) && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Will not be imported: {problems.missingName} without a name, {problems.badMobile} with a wrong mobile number, {problems.repeated} repeated in this file.
              Numbers already in the CRM are also skipped. You can download all of them afterwards.
            </p>
          )}
          {rows.length > MOST_ROWS && <p className={errorBox}>Upload at most {MOST_ROWS.toLocaleString('en-IN')} leads in one file.</p>}

          <div>
            <span className={label}>Assign to (optional - several people share the leads in turn)</span>
            <PeoplePicker people={people.filter((p) => p.crm_role)} chosen={assignTo} onChange={setAssignTo} />
          </div>

          {busy && (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 bg-blue-600" style={{ width: `${(sent / rows.length) * 100}%` }} /></div>
              <p className="mt-1 text-xs text-slate-500">{sent} of {rows.length}</p>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={!ready || busy} onClick={run}>{busy ? 'Importing...' : `Import ${rows.length} leads`}</button>
            <button type="button" className={ghost} disabled={busy} onClick={() => { setMapping(null); setSheet([]); }}>Cancel</button>
          </div>
        </section>
      )}

      {result && (
        <section className={`${card} border-emerald-300 bg-emerald-50`}>
          <h3 className="font-bold text-emerald-900">Import finished</h3>
          <p className="text-sm text-emerald-900">
            {result.added} added, {result.assigned} assigned, {result.duplicates} duplicate, {result.invalid} invalid, out of {result.total} rows.
          </p>
          {result.duplicates + result.invalid > 0 && (
            <button type="button" className={`${ghost} mt-2`} onClick={() => downloadFailed(result.batch_id)}>Download rows not imported</button>
          )}
        </section>
      )}

      <section className={card}>
        <h3 className="mb-2 font-bold text-slate-900">Import history</h3>
        {batches.length === 0 ? <p className="text-sm text-slate-500">No uploads yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-800">{b.file_name}</span>
                  <span className="text-xs text-slate-500">{people.find((p) => p.id === b.uploaded_by)?.name ?? 'Someone'} - {dateTime(b.uploaded_at)}</span>
                </span>
                <span className="text-xs text-slate-600">{b.total} rows - {b.added} added - {b.duplicates} duplicate - {b.invalid} invalid - {b.assigned} assigned</span>
                {b.duplicates + b.invalid > 0 && <button type="button" className={ghost} onClick={() => downloadFailed(b.id)}>Download errors</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
