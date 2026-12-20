// Revision cards: questions the employee got wrong in a test they later passed, asked again after 1, 3, 7 and 21 days.
// A right answer moves the card to a longer wait; a wrong one brings it back tomorrow. Only the person's own progress is saved.

import { useEffect, useMemo, useState } from 'react';
import { loadRevisionDue, saveRevisionAnswer } from '../../services/engagement/engagementService';
import type { RevisionCard } from '../../services/engagement/engagementService';

function shuffled<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function RevisionModal({ onClose }: { onClose: (answered: number) => void }) {
  const [cards, setCards] = useState<RevisionCard[] | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    loadRevisionDue(10)
      .then((c) => { if (alive) setCards(c.map((x) => ({ ...x, options: shuffled(x.options) }))); })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your revision cards.'); });
    return () => { alive = false; };
  }, []);

  const card = cards?.[index];
  const answered = done ? (cards?.length ?? 0) : index + (picked ? 1 : 0);
  const correctOption = useMemo(() => card?.options.find((o) => o.correct) ?? null, [card]);

  async function pick(optionId: string) {
    if (!card || picked) return;
    setPicked(optionId);
    const ok = card.options.find((o) => o.id === optionId)?.correct === true;
    if (ok) setRight((n) => n + 1);
    try { await saveRevisionAnswer(card.questionId, ok); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this answer.'); }
  }

  function next() {
    if (!cards) return;
    if (index + 1 < cards.length) { setIndex(index + 1); setPicked(null); } else setDone(true);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Revision cards">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">🔁 Revise your mistakes</h3>
            <p className="text-xs text-slate-500">Questions you missed earlier. Get them right and they come back less often.</p>
          </div>
          <button type="button" onClick={() => onClose(answered)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100">Close</button>
        </div>

        <div className="space-y-4 px-5 py-5">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {!cards && !error && <p className="py-8 text-center text-sm text-slate-400">Loading…</p>}
          {cards && cards.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Nothing to revise right now. 🎉 Come back after your next test.</p>}

          {cards && cards.length > 0 && !done && card && (
            <>
              <p className="text-xs font-semibold text-slate-400">Card {index + 1} of {cards.length} · from “{card.testTitle}”</p>
              <p className="text-base font-semibold leading-snug text-slate-900">{card.text}</p>
              <div className="space-y-2">
                {card.options.map((o) => {
                  const chosen = picked === o.id;
                  const show = picked !== null;
                  const cls = !show ? 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50'
                    : o.correct ? 'border-emerald-400 bg-emerald-50'
                    : chosen ? 'border-rose-400 bg-rose-50' : 'border-slate-200 opacity-60';
                  return (
                    <button key={o.id} type="button" disabled={show} onClick={() => void pick(o.id)} className={`w-full rounded-xl border px-4 py-3 text-left text-sm text-slate-800 transition ${cls}`}>
                      {o.text}{show && o.correct ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
              {picked && (
                <div className="flex items-center justify-between gap-3">
                  <p className={`text-sm font-semibold ${card.options.find((o) => o.id === picked)?.correct ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {card.options.find((o) => o.id === picked)?.correct ? 'Correct! You will see this one later.' : `Not quite. The answer: ${correctOption?.text ?? ''}. You will see it again tomorrow.`}
                  </p>
                  <button type="button" onClick={next} className="flex-shrink-0 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-700">{index + 1 < cards.length ? 'Next →' : 'Finish'}</button>
                </div>
              )}
            </>
          )}

          {cards && cards.length > 0 && done && (
            <div className="py-6 text-center">
              <p className="text-4xl">🎉</p>
              <p className="mt-2 text-lg font-bold text-slate-900">Revision done</p>
              <p className="text-sm text-slate-500">{right} of {cards.length} right this time.</p>
              <button type="button" onClick={() => onClose(cards.length)} className="mt-4 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">Done</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
