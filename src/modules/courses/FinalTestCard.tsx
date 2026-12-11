// "Final test" card of the simple My Courses screen: an optional test at the very end of a course, with an optional
// certificate for everyone who passes.
//
// The questions are edited with the same full test editor as every other test in the app (Induction, Projects, a lesson's own
// test): write them one by one, make them with the AI Quiz Maker from the course's text, bulk upload a CSV (a sample is
// downloadable), set marks, pick questions from a quiz or exam.

import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';
import * as testRepo from '../../repositories/simpleCourse/finalTestRepository';
import type { FinalTest } from '../../repositories/simpleCourse/finalTestRepository';
import { loadQuestionsWithOptions } from '../../services/question/questionService';
import type { Question } from '../../types/question';
import { htmlToText } from '../../utils/htmlToText';
import TestQuestionsEditor from '../../components/shared/TestQuestionsEditor';
import { uploadImage } from '../../services/contentEditor/contentEditorService';
import { fitCardImage } from '../../utils/fitCardImage';

const INPUT = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400';
const BTN = 'rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50';

export default function FinalTestCard({ courseId, courseName, companyId, canEdit, hasChapter, certificateReady }: {
  courseId: string; courseName: string; companyId: string | null; canEdit: boolean; hasChapter: boolean;
  /** False when the company has no certificate design yet — we then say so instead of promising a certificate. */
  certificateReady: boolean;
}) {
  const [test, setTest] = useState<FinalTest | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('Final test');
  const [passPct, setPassPct] = useState('60');
  const [certificate, setCertificate] = useState(true);
  const [minutes, setMinutes] = useState('30');
  const [attempts, setAttempts] = useState('3');
  const [shuffleQ, setShuffleQ] = useState(false);
  const [shuffleO, setShuffleO] = useState(false);
  const [showCorrect, setShowCorrect] = useState(true);
  const [mustPass, setMustPass] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [options, setOptions] = useState<Record<string, { option_text: string; is_correct: boolean }[]>>({});
  const [aiText, setAiText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function say(m: string) { setNotice(m); setTimeout(() => setNotice(''), 4000); }

  // ── Card picture: what employees see on the separate "Final test" card after the chapters
  const [picBusy, setPicBusy] = useState(false);
  async function setPicture(file: File | null) {
    if (!test) return;
    setPicBusy(true);
    setError('');
    try {
      const url = file ? (await uploadImage(await fitCardImage(file))).url : '';
      await testRepo.setFinalTestThumbnail(test.lessonId, url);
      setTest({ ...test, thumbnail: url });
      say(file ? 'Card picture saved.' : 'Card picture removed.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the picture.');
    } finally {
      setPicBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    testRepo.getFinalTest(courseId)
      .then((t) => { if (!cancelled) setTest(t); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the test.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [courseId]);

  const loadQuestions = useCallback(async (assessmentId: string) => {
    const loaded = await loadQuestionsWithOptions(assessmentId);
    setQuestions(loaded.questions);
    setOptions(loaded.optionsByQuestion);
  }, []);

  /** The AI Quiz Maker starts from the text of the whole course (the trainer can still change it there). */
  async function loadCourseText() {
    const { data: mods } = await supabase.from('modules').select('id, module_name, module_order').eq('course_id', courseId).order('module_order');
    const ids = (mods ?? []).map((m) => m.id as string);
    if (ids.length === 0) { setAiText(courseName); return; }
    const { data: lessons } = await supabase.from('lessons').select('module_id, lesson_title, lesson_type, content, parts, display_order').in('module_id', ids).order('display_order');
    const parts: string[] = [courseName];
    for (const l of (lessons ?? []) as { lesson_title: string; lesson_type: string; content: string | null; parts: { title: string; html: string }[] | null }[]) {
      if (l.lesson_type === 'quiz') continue;
      const body = [htmlToText(l.content ?? ''), ...(l.parts ?? []).map((p) => `${p.title}\n${htmlToText(p.html ?? '')}`)].filter(Boolean).join('\n');
      if (body.trim()) parts.push(`${l.lesson_title}\n${body}`);
    }
    setAiText(parts.join('\n\n').slice(0, 20000));
  }

  async function startEditing(t: FinalTest | null) {
    setError('');
    setTitle(t?.title ?? (courseName.trim() || 'Final test'));
    setPassPct(String(t?.passPct ?? 60));
    setCertificate(t ? t.certificate : true);
    setMinutes(String(t?.durationMinutes ?? 30)); setAttempts(String(t?.maxAttempts ?? 3));
    setShuffleQ(t?.shuffleQuestions ?? false); setShuffleO(t?.shuffleOptions ?? false); setShowCorrect(t?.showCorrect ?? true); setMustPass(t?.mustPass ?? false);
    setEditing(true);
    if (t) {
      try { await loadQuestions(t.assessmentId); void loadCourseText(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the questions.'); }
    }
  }

  /** Creates the test, or saves its name / pass mark / certificate. The questions below are saved by their own editor. */
  async function saveSettings() {
    if (!companyId) return;
    setBusy(true);
    setError('');
    try {
      const input = { title, passPct: Number(passPct), certificate, durationMinutes: Number(minutes), maxAttempts: Number(attempts), shuffleQuestions: shuffleQ, shuffleOptions: shuffleO, showCorrect, mustPass };
      if (test) {
        await testRepo.updateFinalTestSettings(test, input);
        setTest(await testRepo.getFinalTest(courseId));
        say('Test settings saved.');
      } else {
        const created = await testRepo.createFinalTest(companyId, courseId, input);
        setTest(created);
        await loadQuestions(created.assessmentId);
        void loadCourseText();
        say('Test created — now add its questions below.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the test.');
    } finally {
      setBusy(false);
    }
  }

  async function questionsSaved() {
    if (!test) return;
    await loadQuestions(test.assessmentId);
    const fresh = await testRepo.getFinalTest(courseId);
    if (fresh) await testRepo.setFinalTestVisible(fresh.lessonId, fresh.questions.length > 0);
    setTest(fresh);
  }

  async function remove() {
    if (!test) return;
    const warn = test.attempts > 0
      ? `Employees have already started this test (${test.attempts} time${test.attempts === 1 ? '' : 's'}). Removing it also removes their results. Remove anyway?`
      : 'Remove the final test from this course?';
    if (!confirm(warn)) return;
    setBusy(true);
    setError('');
    try {
      await testRepo.deleteFinalTest(test);
      setTest(null);
      setEditing(false);
      setQuestions([]); setOptions({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the test.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return null;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-800">Final test <span className="font-normal text-slate-400">(optional)</span></h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {test
              ? `${test.questions.length} question${test.questions.length === 1 ? '' : 's'} · pass mark ${test.passPct}% · ${test.certificate ? 'certificate for those who pass' : 'no certificate'}${test.mustPass ? ' · in Pending tests until passed' : ''}${test.questions.length === 0 ? ' · add questions before employees reach it' : ''}`
              : 'End the course with a short test. Employees who pass can get a certificate automatically.'}
          </p>
        </div>
        {!editing && canEdit && (
          test ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => void startEditing(test)} className={`${BTN} border border-slate-300 text-slate-700 hover:bg-slate-50`}>Edit test</button>
              <button type="button" disabled={busy} onClick={() => void remove()} className={`${BTN} text-red-600 hover:bg-red-50`}>Remove</button>
            </div>
          ) : (
            <button type="button" disabled={!hasChapter} onClick={() => void startEditing(null)} className={`${BTN} bg-slate-900 text-white hover:bg-slate-700`}>+ Add a final test</button>
          )
        )}
      </div>

      {test && canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2">
          {test.thumbnail
            ? <img src={test.thumbnail} alt="" className="h-14 w-24 rounded-lg object-cover ring-1 ring-slate-200" />
            : <div className="flex h-14 w-24 items-center justify-center rounded-lg bg-gradient-to-br from-slate-800 to-slate-900 text-lg ring-1 ring-slate-200" aria-hidden="true">🏆</div>}
          <div>
            <p className="text-xs font-semibold text-slate-600">Card picture</p>
            <p className="text-[11px] text-slate-400">Employees see the final test as its own card after the chapters.</p>
          </div>
          <label className={`${BTN} cursor-pointer border border-slate-300 bg-white py-1.5 text-xs text-slate-700 hover:bg-slate-50 ${picBusy ? 'pointer-events-none opacity-50' : ''}`}>
            {picBusy ? 'Uploading…' : test.thumbnail ? 'Replace' : 'Upload'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ''; if (f) void setPicture(f); }} />
          </label>
          {test.thumbnail && <button type="button" disabled={picBusy} onClick={() => void setPicture(null)} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>}
        </div>
      )}

      {notice && <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-700">{notice}</p>}
      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {editing && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <label className="block text-xs font-semibold text-slate-600">
              Test name <span className="font-normal text-slate-400">(printed on the certificate)</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${INPUT} mt-1`} />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Pass mark (%)
              <input type="number" min={1} max={100} value={passPct} onChange={(e) => setPassPct(e.target.value)} className={`${INPUT} mt-1`} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">Timer (minutes)
              <input type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${INPUT} mt-1`} />
            </label>
            <label className="text-xs font-semibold text-slate-600">Tries allowed
              <input type="number" min={1} max={50} value={attempts} onChange={(e) => setAttempts(e.target.value)} className={`${INPUT} mt-1`} />
            </label>
            <label className="mt-5 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={shuffleQ} onChange={(e) => setShuffleQ(e.target.checked)} /> Shuffle questions</label>
            <label className="mt-5 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={shuffleO} onChange={(e) => setShuffleO(e.target.checked)} /> Shuffle options</label>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={showCorrect} onChange={(e) => setShowCorrect(e.target.checked)} />
            <span>Show the right answers after the test</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={mustPass} onChange={(e) => setMustPass(e.target.checked)} />
            <span><b>Show in Reports → Pending tests</b> until they pass. Off = optional there.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={certificate} onChange={(e) => setCertificate(e.target.checked)} />
            <span>
              Give a certificate to everyone who passes
              {!certificateReady && <span className="block text-xs text-amber-600">Your company has no certificate design yet — ask your administrator to add one under Certificates.</span>}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={() => void saveSettings()} className={`${BTN} bg-emerald-600 text-white hover:bg-emerald-500`}>
              {busy ? 'Saving…' : test ? 'Save test settings' : 'Create test'}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={`${BTN} text-slate-600 hover:bg-slate-100`}>Close</button>
          </div>

          {test ? (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-500">Questions ({questions.length}) — write them, make them with AI, or bulk upload a CSV</p>
              <TestQuestionsEditor
                collapsible
                assessmentId={test.assessmentId}
                questions={questions}
                optionsByQuestion={options}
                onSaved={questionsSaved}
                showToast={say}
                csv
                aiSourceText={aiText}
              />
            </div>
          ) : (
            <p className="text-xs text-slate-400">Press “Create test” once to unlock adding questions (by hand, with AI, or from a CSV).</p>
          )}
        </div>
      )}
    </div>
  );
}
