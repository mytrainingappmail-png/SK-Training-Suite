// Shown once, when the employee has just read the last part of a topic.

import QuizConfetti from '../quiz/QuizConfetti';
import OwnerText from './OwnerText';

export default function TopicCelebration({ parts, action, onClose }: {
  parts: number;
  /** The natural next step (e.g. "Mark complete & continue"); without it there is only Close. */
  action?: { label: string; onClick: () => void };
  onClose: () => void;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Topic finished" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4">
      <QuizConfetti />
      <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        <p className="text-5xl" aria-hidden="true">🎉</p>
        <h3 className="mt-3 text-2xl font-black text-slate-900"><OwnerText textKey="celebrate_title" /></h3>
        <p className="mt-2 text-sm text-slate-600"><OwnerText textKey="celebrate_message" values={{ count: parts }} /></p>
        <div className="mt-5 flex flex-col gap-2">
          {action && (
            <button type="button" onClick={action.onClick} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-95">{action.label}</button>
          )}
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Close</button>
        </div>
      </div>
    </div>
  );
}
