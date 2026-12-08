// Admin: the one small question after a part ("quick check"). Written by hand or drafted by AI from the part's text; it is
// saved together with the part, and a half-written one (no right answer, fewer than two options) is not saved.

import { useState } from 'react';
import { generateQuizQuestions } from '../../services/aiQuiz/aiQuizService';
import { cleanCheck } from '../../types/sectionParts';
import type { PartCheck } from '../../types/sectionParts';
import { htmlToText } from '../../utils/htmlToText';

const INPUT = 'w-full min-w-0 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40';
const BTN = 'rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50';

export default function PartCheckEditor({ check, title, html, onChange }: {
  check: PartCheck | undefined;
  title: string;
  html: string;
  onChange: (next: PartCheck | undefined) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function writeWithAi() {
    if (check?.question.trim() && !window.confirm('Replace this question with a new one from AI?')) return;
    setBusy(true);
    setError('');
    try {
      const { questions } = await generateQuizQuestions({ content: `${title}\n${htmlToText(html)}`, count: 1, difficulty: 'easy', language: 'english' });
      const q = questions[0];
      if (!q) throw new Error('The AI did not return a question. Please try again.');
      onChange({ question: q.text, options: q.options, answer: q.correct_index, why: q.explanation });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make a question right now.');
    } finally {
      setBusy(false);
    }
  }

  const aiButton = (
    <button type="button" disabled={busy} onClick={() => void writeWithAi()} className={`${BTN} border-violet-300 bg-white text-violet-700 hover:bg-violet-50`}>
      {busy ? 'Writing…' : '✨ Write with AI'}
    </button>
  );

  if (!check) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChange({ question: '', options: ['', '', '', ''], answer: 0 })} className={`${BTN} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>❓ Add quick check question</button>
        {aiButton}
        <span className="text-xs text-slate-400">Optional — one question after this part, no marks.</span>
        {error && <p className="w-full text-xs text-red-600">{error}</p>}
      </div>
    );
  }

  const options = check.options.length >= 4 ? check.options : [...check.options, ...Array(4 - check.options.length).fill('')];
  const set = (patch: Partial<PartCheck>) => onChange({ ...check, options, ...patch });

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
      <p className="text-xs font-bold text-violet-900">Quick check question (shown after this part)</p>
      <input value={check.question} onChange={(e) => set({ question: e.target.value })} placeholder="Question" aria-label="Quick check question" className={INPUT} />
      {options.map((o, i) => (
        <label key={i} className="flex items-center gap-2">
          <input type="radio" checked={check.answer === i} onChange={() => set({ answer: i })} title="This is the right answer" aria-label={`Option ${i + 1} is the right answer`} />
          <input value={o} onChange={(e) => set({ options: options.map((x, k) => (k === i ? e.target.value : x)) })} placeholder={i < 2 ? `Option ${i + 1}` : `Option ${i + 1} (optional)`} aria-label={`Option ${i + 1}`} className={INPUT} />
        </label>
      ))}
      <input value={check.why ?? ''} onChange={(e) => set({ why: e.target.value })} placeholder="Why it is right (optional, one line)" aria-label="Explanation" className={INPUT} />
      <p className={`text-[11px] ${cleanCheck(check) ? 'text-slate-500' : 'font-semibold text-amber-700'}`}>
        {cleanCheck(check) ? 'Tick the circle next to the right answer, check the wording, then save.' : 'Not complete yet: write the question and at least 2 options, and tick the right one. Otherwise it is not saved.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {aiButton}
        <button type="button" onClick={() => onChange(undefined)} className={`${BTN} border-red-200 bg-white text-red-600 hover:bg-red-50`}>Remove question</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
