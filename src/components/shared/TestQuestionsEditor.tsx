// All the questions of one test on one screen, like the live quiz builder: every question with its
// options open for editing, one "Save all changes" button at the bottom. Used by Induction tests,
// Project tests and Course tests (Assessment). Settings that are not shown here (difficulty, negative
// marks, hint, picture…) are kept exactly as they are when a question is saved.

import { useEffect, useMemo, useRef, useState } from 'react';
import CollapseHeader from './CollapseHeader';
import { createQuestionsBulk, saveQuestion, removeQuestion, editQuestionText, setMarksForQuestions } from '../../services/question/questionService';
import { defaultQuestionForm } from '../../types/question';
import type { Question, QuestionWithOptionsForm } from '../../types/question';
import AiQuizMakerModal from './AiQuizMakerModal';
import type { AiQuestion } from '../../services/aiQuiz/aiQuizService';
import ImportFromQuizModal from './ImportFromQuizModal';
import type { ImportedQuestion } from './ImportFromQuizModal';
import { csvToQuestions, questionsToCsv, sampleQuestionsCsv } from './questionCsv';
import { downloadTextFile } from './faqCsv';

type Opt = { option_text: string; is_correct: boolean };

interface Row {
  key: string;
  id: string | null;            // null = new, not saved yet
  q: Question | null;           // the stored question (to keep its other settings)
  code: string;
  order: number;
  type: string;
  text: string;
  marks: number;
  options: Opt[];
  removed: boolean;
  saved: string;                // snapshot of what is stored, to tell what changed
  savedText: string;
  savedMarks: number;
  savedOpts: string;            // the options part of the snapshot alone
  explanation?: string;         // only for questions drafted by the AI Quiz Maker / imported from a quiz — saved with the new question
  imageUrl?: string;            // only for questions imported from a quiz that had a picture
}

const OPTION_TYPES = ['mcq', 'multiple_select', 'true_false'];
const TYPE_LABEL: Record<string, string> = { mcq: 'Single choice', multiple_select: 'Multiple choice', true_false: 'True / False' };
const MIN_OPTIONS = 4;
const MAX_OPTIONS = 6;
const INPUT = 'w-full rounded-lg bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/40 disabled:opacity-60';

const optsKey = (options: Opt[]) => JSON.stringify(options.filter((o) => o.option_text.trim()).map((o) => [o.option_text.trim(), o.is_correct]));
const snap = (text: string, marks: number, options: Opt[]) =>
  JSON.stringify([text.trim(), marks, JSON.parse(optsKey(options))]);

function pad(options: Opt[], type: string): Opt[] {
  const out = options.map((o) => ({ option_text: o.option_text, is_correct: o.is_correct }));
  if (type === 'true_false') return out;
  while (out.length < MIN_OPTIONS) out.push({ option_text: '', is_correct: false });
  return out;
}

let newKey = 0;
function blankRow(order: number): Row {
  return {
    key: `new-${++newKey}`, id: null, q: null, code: `q-${Date.now().toString(36)}-${newKey}`, order, type: 'mcq', text: '', marks: 1, removed: false,
    options: pad([{ option_text: '', is_correct: true }], 'mcq'), saved: '', savedText: '', savedMarks: 1, savedOpts: '[]',
  };
}

function rowsFrom(questions: Question[], optionsByQuestion: Record<string, Opt[]>): Row[] {
  return questions.map((q) => {
    const options = optionsByQuestion[q.id] ?? [];
    return {
      key: q.id, id: q.id, q, code: q.question_code, order: q.display_order, type: q.question_type, text: q.question_text, marks: q.marks,
      options: pad(options, q.question_type), removed: false, saved: snap(q.question_text, q.marks, options),
      savedText: q.question_text.trim(), savedMarks: q.marks, savedOpts: optsKey(options),
    };
  });
}

const isLocked = (r: Row) => r.id !== null && !OPTION_TYPES.includes(r.type);

export default function TestQuestionsEditor({ assessmentId, questions, optionsByQuestion, onSaved, showToast, aiSourceText = '', csv = false, collapsible = false, defaultOpen = false }: {
  assessmentId: string;
  /** Keep the questions closed behind an Open bar (the list stays loaded, so unsaved edits are kept when it is closed). */
  collapsible?: boolean;
  /** With collapsible: start open. */
  defaultOpen?: boolean;
  /** Show Bulk Upload CSV / Download Sample CSV / Export CSV next to the add buttons. */
  csv?: boolean;
  /** Text of the page / project this test belongs to — the AI Quiz Maker starts from it (the trainer can change it). */
  aiSourceText?: string;
  questions: Question[];
  optionsByQuestion: Record<string, Opt[]>;
  onSaved: () => Promise<void> | void;
  showToast: (message: string) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  const [saving, setSaving] = useState(false);
  const [bulkMarks, setBulkMarks] = useState('1');
  const [showAi, setShowAi] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const csvRef = useRef<HTMLInputElement>(null);

  // Start again from what is stored whenever it is (re)loaded. A text signature, not the array identity,
  // decides that — the parent may hand over a fresh array on every render without anything having changed.
  const signature = questions.map((q) => `${q.id}|${q.question_text}|${q.marks}|${q.display_order}|${(optionsByQuestion[q.id] ?? []).map((o) => `${o.option_text}:${o.is_correct}`).join(',')}`).join(';');
  useEffect(() => { setRows(rowsFrom(questions, optionsByQuestion)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [signature]);

  const change = (key: string, fn: (r: Row) => Row) => setRows((rs) => rs.map((r) => (r.key === key ? fn(r) : r)));
  const isChanged = (r: Row) => {
    if (isLocked(r)) return false;
    if (r.id === null) return !r.removed && (r.text.trim() !== '' || r.options.some((o) => o.option_text.trim()));
    return r.removed || snap(r.text, r.marks, r.options) !== r.saved;
  };

  const changedCount = useMemo(() => rows.filter(isChanged).length, [rows]);
  const visible = rows.filter((r) => !(r.removed && r.id === null));
  let n = 0;

  const live = rows.filter((r) => !r.removed && !(r.id === null && !isChanged(r)));
  const totalMarks = live.reduce((sum, r) => sum + (Number(r.marks) || 0), 0);
  const editable = live.filter((r) => !isLocked(r));

  // ── Deleting many at once: like the per-question Delete, saved questions are only MARKED (Undo works) and go away
  // when "Save all changes" is pressed; new unsaved ones are simply dropped.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const deletable = rows.filter((r) => !r.removed && !isLocked(r));
  const selectedRows = deletable.filter((r) => selected.has(r.key));
  const allSelected = editable.length > 0 && editable.every((r) => selected.has(r.key));
  const removedCount = rows.filter((r) => r.removed && r.id !== null).length;
  const manyRemoved = removedCount > 3;

  function toggleSelect(key: string) {
    setSelected((s) => { const next = new Set(s); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }

  function markDeleted(keys: Set<string>) {
    setRows((rs) => rs.flatMap((r) => (!keys.has(r.key) || r.removed || isLocked(r) ? [r] : r.id ? [{ ...r, removed: true }] : [])));
    setSelected(new Set());
  }

  function deleteSelected() {
    if (selectedRows.length === 0) return;
    markDeleted(new Set(selectedRows.map((r) => r.key)));
    showToast(`${selectedRows.length} question${selectedRows.length === 1 ? '' : 's'} marked for deletion — press Save all changes to delete, or Undo.`);
  }

  function deleteAll() {
    if (deletable.length === 0) return;
    if (!confirm(`Delete all ${deletable.length} questions of this test? They go away when you press "Save all changes" (you can still Undo before that).`)) return;
    markDeleted(new Set(deletable.map((r) => r.key)));
    showToast('All questions marked for deletion — press Save all changes to delete them, or Undo.');
  }

  function undoAllDeletes() {
    setRows((rs) => rs.map((r) => (r.removed && r.id !== null ? { ...r, removed: false } : r)));
  }

  /** One number for every question's marks — still needs "Save all changes", like any other edit. */
  function applyMarksToAll() {
    const m = Math.max(1, Math.floor(Number(bulkMarks) || 1));
    setBulkMarks(String(m));
    setRows((rs) => rs.map((r) => (r.removed || isLocked(r) ? r : { ...r, marks: m })));
    showToast(`Marks set to ${m} for all ${editable.length} questions — press Save all changes to keep it.`);
  }

  /** Questions drafted by the AI go in as NEW, unsaved rows — read, edit, then "Save all changes". */
  function addAiQuestions(list: AiQuestion[]) {
    setRows((rs) => [
      ...rs,
      ...list.map((q) => ({
        ...blankRow(0),
        text: q.text,
        options: q.options.map((t, i) => ({ option_text: t, is_correct: i === q.correct_index })),
        explanation: q.explanation,
      })),
    ]);
    setShowAi(false);
    showToast(`Added ${list.length} AI question${list.length === 1 ? '' : 's'} at the bottom — read them, fix anything, then press Save all changes.`);
  }

  /** A CSV file becomes NEW, unsaved rows - read, edit, then "Save all changes". */
  async function importCsv(file: File) {
    try {
      const list = csvToQuestions(await file.text());
      if (list.length === 0) { showToast('No valid rows found in that CSV - each row needs the question and at least two options. Download the sample to see the format.'); return; }
      setRows((rs) => [
        ...rs,
        ...list.map((c) => ({
          ...blankRow(0), text: c.text, marks: c.marks,
          options: pad(c.options.map((t, i) => ({ option_text: t, is_correct: i === c.correctIndex })), 'mcq'),
        })),
      ]);
      showToast(`Added ${list.length} question${list.length === 1 ? '' : 's'} from the CSV at the bottom - read them, then press Save all changes.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not read that CSV.');
    }
  }

  function exportCsv() {
    const list = rows.filter((r) => !r.removed && r.id !== null && OPTION_TYPES.includes(r.type) && r.type !== 'multiple_select').map((r) => {
      const opts = r.options.filter((o) => o.option_text.trim()).slice(0, 4);
      return { text: r.text, options: opts.map((o) => o.option_text), correctIndex: Math.max(0, opts.findIndex((o) => o.is_correct)), marks: Number(r.marks) || 1 };
    });
    downloadTextFile(questionsToCsv(list), 'questions.csv');
  }

  /** Questions picked from a Live Quiz / Exam also go in as NEW, unsaved rows - read, edit, then "Save all changes". */
  function addImportedQuestions(list: ImportedQuestion[]) {
    setRows((rs) => [
      ...rs,
      ...list.map((q) => ({
        ...blankRow(0),
        type: q.type,
        text: q.text,
        marks: q.marks,
        options: pad(q.options, q.type),
        explanation: q.explanation,
        imageUrl: q.image_url,
      })),
    ]);
    setShowImport(false);
    showToast(`Added ${list.length} question${list.length === 1 ? '' : 's'} from the quiz at the bottom — read them, then press Save all changes.`);
  }

  function duplicate(key: string) {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      if (i < 0) return rs;
      const src = rs[i];
      const copy: Row = { ...blankRow(0), type: src.type, text: src.text, marks: src.marks, options: src.options.map((o) => ({ ...o })) };
      return [...rs.slice(0, i + 1), copy, ...rs.slice(i + 1)];
    });
  }

  // Closing the tab or reloading with unsaved edits asks first (the browser's own message).
  useEffect(() => {
    if (changedCount === 0) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changedCount]);

  function validate(r: Row, label: string): string | null {
    if (!r.text.trim()) return `${label}: the question is empty.`;
    const filled = r.options.filter((o) => o.option_text.trim());
    if (filled.length < 2) return `${label}: add at least 2 options.`;
    const correct = filled.filter((o) => o.is_correct).length;
    if (correct === 0) return `${label}: tick which option is correct (the letter on the left) — and it must have text.`;
    if (r.type !== 'multiple_select' && correct > 1) return `${label}: only one option can be correct.`;
    return null;
  }

  async function saveAll() {
    const todo = rows.filter(isChanged);
    if (todo.length === 0) return;
    // Check everything first so nothing is half-saved because of a typo.
    let label = 0;
    for (const r of rows) {
      if (r.removed) continue;
      label++;
      if (isChanged(r)) {
        const problem = validate(r, `Question ${label}`);
        if (problem) { showToast(problem); return; }
      }
    }
    setSaving(true);
    try {
      let nextOrder = Math.max(0, ...rows.filter((r) => r.id).map((r) => r.order)) + 1;
      for (const r of todo.filter((x) => x.removed && x.id)) await removeQuestion(r.id!);
      const toCreate: QuestionWithOptionsForm[] = [];
      const keep = todo.filter((x) => !x.removed);
      // 1) only the marks changed (same wording and options): one call per distinct marks value
      const marksOnly = keep.filter((x) => x.id && x.text.trim() === x.savedText && optsKey(x.options) === x.savedOpts);
      const byMarks = new Map<number, string[]>();
      for (const x of marksOnly) {
        const m = Math.max(1, Number(x.marks) || 1);
        byMarks.set(m, [...(byMarks.get(m) ?? []), x.id!]);
      }
      for (const [m, ids] of byMarks) await setMarksForQuestions(ids, m);
      for (const r of keep.filter((x) => !marksOnly.includes(x))) {
        // 2) wording (and/or marks) changed but the options did not: update just those fields
        if (r.id && optsKey(r.options) === r.savedOpts) { await editQuestionText(r.id, r.text, Math.max(1, Number(r.marks) || 1)); continue; }
        // 3) options changed, or a new question: full save
        const options = r.options.filter((o) => o.option_text.trim()).map((o, i) => ({ option_text: o.option_text.trim(), is_correct: o.is_correct, display_order: i + 1 }));
        const base: QuestionWithOptionsForm = r.q
          ? {
            ...defaultQuestionForm,
            assessment_id: r.q.assessment_id, question_code: r.q.question_code, question_type: r.q.question_type, difficulty_level: r.q.difficulty_level,
            negative_marks: r.q.negative_marks, time_limit_seconds: r.q.time_limit_seconds, explanation: r.q.explanation, hint: r.q.hint,
            mandatory: r.q.mandatory, randomize_options: r.q.randomize_options, attachment_url: r.q.attachment_url, image_url: r.q.image_url, active: r.q.active,
            display_order: r.q.display_order, question_text: '', marks: 1, options: [],
          }
          : { ...defaultQuestionForm, assessment_id: assessmentId, question_code: r.code, question_type: r.type as QuestionWithOptionsForm['question_type'], display_order: nextOrder++, explanation: r.explanation ?? '', image_url: r.imageUrl ?? '' };
        const form = { ...base, question_text: r.text.trim(), marks: Math.max(1, Number(r.marks) || 1), options };
        if (r.id) await saveQuestion(r.id, form); else toCreate.push(form);
      }
      await createQuestionsBulk(toCreate);
      await onSaved();
      showToast(`Saved ${todo.length} change${todo.length === 1 ? '' : 's'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save the questions.');
      // Show what is stored now, so a half-finished save is never hidden.
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {collapsible && (
        <CollapseHeader
          icon="📝" title="Test questions"
          detail={`${live.length} question${live.length === 1 ? '' : 's'} · ${totalMarks} mark${totalMarks === 1 ? '' : 's'}`}
          open={open} onToggle={() => setOpen((o) => !o)}
          extra={changedCount > 0 ? (
            <span className="flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-600">{changedCount} unsaved change{changedCount === 1 ? '' : 's'}</span>
              <button type="button" onClick={saveAll} disabled={saving} className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
            </span>
          ) : undefined}
        />
      )}
      <div className={open ? '' : 'hidden'}>
      {editable.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <p className="text-xs font-semibold text-slate-500">{live.length} question{live.length === 1 ? '' : 's'} · {totalMarks} mark{totalMarks === 1 ? '' : 's'} in total</p>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="bulk-marks" className="text-xs font-semibold text-slate-500">Marks for every question</label>
            <input
              id="bulk-marks" type="number" min={1} value={bulkMarks}
              onChange={(e) => setBulkMarks(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') applyMarksToAll(); }}
              className="w-16 rounded-lg bg-white px-2 py-1 text-sm ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
            />
            <button type="button" onClick={applyMarksToAll} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">Apply to all</button>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 border-t border-slate-200 pt-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
              <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(editable.map((r) => r.key)))} />
              Select all
            </label>
            {selectedRows.length > 0 && <span className="text-xs text-slate-500">{selectedRows.length} selected</span>}
            <span className="flex-1" />
            <button type="button" onClick={deleteSelected} disabled={selectedRows.length === 0} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
              🗑 Delete selected{selectedRows.length > 0 ? ` (${selectedRows.length})` : ''}
            </button>
            <button type="button" onClick={deleteAll} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
              Delete all questions
            </button>
          </div>
        </div>
      )}
      {removedCount > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span><b>{removedCount}</b> question{removedCount === 1 ? '' : 's'} will be deleted when you press <b>Save all changes</b>.</span>
          <button type="button" onClick={undoAllDeletes} className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold hover:bg-red-100">Undo all deletes</button>
        </div>
      )}
      <div className="space-y-4">
        {visible.length === 0 && <p className="text-xs text-slate-400">No questions yet — add one below, make them with AI, or bulk upload a CSV.</p>}
        {visible.map((r) => {
          const num = r.removed ? null : ++n;
          const dirty = isChanged(r);
          if (r.removed) {
            if (manyRemoved) return null; // one summary line above instead of a long list
            return (
              <div key={r.key} className="flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50/60 px-4 py-3 text-sm text-red-700">
                <span className="truncate line-through">{r.text || 'Question'}</span>
                <button type="button" onClick={() => change(r.key, (x) => ({ ...x, removed: false }))} className="flex-shrink-0 text-xs font-semibold underline">Undo delete</button>
              </div>
            );
          }
          if (isLocked(r)) {
            return (
              <div key={r.key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-bold text-slate-700">Q{num} <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{r.type.replace('_', ' ')}</span></p>
                <p className="mt-1 text-sm text-slate-700">{r.text}</p>
                <p className="mt-1 text-[11px] text-slate-400">This kind of question is edited with its own Edit button in the list above.</p>
              </div>
            );
          }
          const multi = r.type === 'multiple_select';
          const fixedText = r.type === 'true_false';
          return (
            <div key={r.key} className={`rounded-xl border p-4 ${dirty ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-white'}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="flex items-center text-sm font-bold text-slate-700">
                  <input type="checkbox" aria-label={`Select question ${num}`} checked={selected.has(r.key)} onChange={() => toggleSelect(r.key)} className="mr-2" />
                  Q{num}
                  {r.type !== 'mcq' && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">{TYPE_LABEL[r.type]}</span>}
                  {dirty && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">{r.id ? 'edited' : 'new'}</span>}
                </p>
                <span className="flex items-center gap-3">
                  <button type="button" onClick={() => duplicate(r.key)} className="text-xs font-semibold text-indigo-600 hover:underline">Duplicate</button>
                  <button
                    type="button"
                    onClick={() => (r.id ? change(r.key, (x) => ({ ...x, removed: true })) : setRows((rs) => rs.filter((x) => x.key !== r.key)))}
                    className="text-xs font-semibold text-red-500 hover:underline"
                  >Delete</button>
                </span>
              </div>
              <textarea
                value={r.text} rows={2} placeholder="Type the question"
                onChange={(e) => change(r.key, (x) => ({ ...x, text: e.target.value }))}
                className={`${INPUT} mb-3`}
              />
              <div className="space-y-2">
                {r.options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <button
                      type="button" title={multi ? 'Tick every correct answer' : 'Mark as the correct answer'}
                      onClick={() => change(r.key, (x) => ({ ...x, options: x.options.map((p, pi) => (multi ? (pi === i ? { ...p, is_correct: !p.is_correct } : p) : { ...p, is_correct: pi === i })) }))}
                      className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${o.is_correct ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                    >{String.fromCharCode(65 + i)}</button>
                    <input
                      value={o.option_text} placeholder={`Option ${String.fromCharCode(65 + i)}`} disabled={fixedText}
                      onChange={(e) => change(r.key, (x) => ({ ...x, options: x.options.map((p, pi) => (pi === i ? { ...p, option_text: e.target.value } : p)) }))}
                      className={INPUT}
                    />
                  </div>
                ))}
              </div>
              {r.id === null && r.explanation !== undefined && (
                <input
                  value={r.explanation} placeholder="Explanation shown after the test (optional)"
                  onChange={(e) => change(r.key, (x) => ({ ...x, explanation: e.target.value }))}
                  className={`${INPUT} mt-3 text-xs italic`}
                />
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  Marks
                  <input
                    type="number" min={1} value={r.marks}
                    onChange={(e) => change(r.key, (x) => ({ ...x, marks: Number(e.target.value) }))}
                    className="w-16 rounded-lg bg-slate-50 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
                  />
                </label>
                {!fixedText && r.options.length < MAX_OPTIONS && (
                  <button type="button" onClick={() => change(r.key, (x) => ({ ...x, options: [...x.options, { option_text: '', is_correct: false }] }))} className="text-xs font-semibold text-indigo-600 hover:underline">+ Add option</button>
                )}
                <span className="text-[11px] text-slate-400">Green letter = correct answer{multi ? 's' : ''}. Empty options are ignored.</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRows((rs) => [...rs, blankRow(0)])} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            + Add Question
          </button>
          <button type="button" onClick={() => setShowAi(true)} className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90">
            ✨ Make questions with AI
          </button>
          <button type="button" onClick={() => setShowImport(true)} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">
            📥 Import from a Quiz / Exam
          </button>
          {csv && (
            <>
              <button type="button" onClick={() => csvRef.current?.click()} className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100">
                📄 Bulk Upload CSV
              </button>
              <input ref={csvRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importCsv(f); }} />
              <button type="button" onClick={() => downloadTextFile(sampleQuestionsCsv(), 'questions-sample.csv')} className="px-2 py-2 text-xs font-semibold text-slate-500 hover:underline">Download Sample CSV</button>
              {rows.some((r) => r.id !== null && !r.removed) && <button type="button" onClick={exportCsv} className="px-2 py-2 text-xs font-semibold text-slate-500 hover:underline">Export CSV</button>}
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs font-semibold ${changedCount ? 'text-amber-600' : 'text-slate-400'}`}>
            {changedCount ? `${changedCount} unsaved change${changedCount === 1 ? '' : 's'}` : 'Everything saved'}
          </span>
          {changedCount > 0 && (
            <button
              type="button" disabled={saving}
              onClick={() => setRows(rowsFrom(questions, optionsByQuestion))}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >Discard changes</button>
          )}
          <button
            type="button" onClick={saveAll} disabled={saving || changedCount === 0}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >{saving ? 'Saving…' : 'Save all changes'}</button>
        </div>
      </div>
      </div>
      {showImport && <ImportFromQuizModal existingTexts={live.map((r) => r.text)} onAdd={addImportedQuestions} onClose={() => setShowImport(false)} />}
      {showAi && <AiQuizMakerModal sourceText={aiSourceText} onAdd={addAiQuestions} onClose={() => setShowAi(false)} />}
    </div>
  );
}
