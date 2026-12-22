import type { CrmLead, CrmStage, ScoreParts } from '../../types/crm';
import { buyingChance, followUpPriority, nextStep, temperature, type StepAction } from '../../utils/crmScore';
import { scoreBars } from '../../utils/crmSignals';
import { card, label, primary } from './ui';

interface Props {
  lead: CrmLead;
  stage: CrmStage | undefined;
  parts: ScoreParts | null;
  /** left out when the lead cannot be worked on (archived) */
  onStep?: (action: StepAction) => void;
}

export default function ScoreCard({ lead, stage, parts, onStep }: Props) {
  const t = temperature(lead.score);
  const situation = { outcome: stage?.outcome ?? 'open', stageCode: stage?.code ?? null, lostPending: lead.lost_pending, followUpAt: lead.next_follow_up_at };
  const step = nextStep(situation);
  const bars = parts && situation.outcome === 'open' ? scoreBars(parts.weights, parts.fractions) : [];
  return (
    <section className={card}>
      <span className={label}>Lead score</span>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 text-xl font-bold text-slate-900" style={{ borderColor: t.colour }}>{lead.score}</div>
        <dl className="grid flex-1 grid-cols-3 gap-x-3 gap-y-1 text-sm">
          <div><dt className="text-xs text-slate-400">Temperature</dt><dd className="font-semibold" style={{ color: t.colour }}>{t.label}</dd></div>
          <div><dt className="text-xs text-slate-400">Buying chance (indicative)</dt><dd className="font-semibold text-slate-800">{buyingChance(lead.score)}</dd></div>
          <div><dt className="text-xs text-slate-400">Follow-up priority</dt><dd className="font-semibold text-slate-800">{followUpPriority(lead.score, situation)}</dd></div>
        </dl>
      </div>

      {bars.length > 0 && (
        <ul className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2" aria-label="Why this score">
          {bars.map((b) => (
            <li key={b.key}>
              <p className="flex justify-between gap-2 text-xs">
                <span className="text-slate-600">{b.name}</span>
                <span className="font-semibold text-slate-800">{b.level}</span>
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full" style={{ width: `${b.fraction * 100}%`, backgroundColor: t.colour }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
        <p className="text-sm">
          <span className="block text-xs text-slate-500">Next action</span>
          <span className="font-semibold text-slate-900">{step.text}</span>
        </p>
        {onStep && step.action && <button type="button" className={primary} onClick={() => onStep(step.action!)}>{step.action.label}</button>}
      </div>
    </section>
  );
}
