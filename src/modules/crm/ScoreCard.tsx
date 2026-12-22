import type { CrmLead, CrmStage } from '../../types/crm';
import { buyingChance, followUpPriority, nextAction, temperature } from '../../utils/crmScore';
import { card, label } from './ui';

export default function ScoreCard({ lead, stage }: { lead: CrmLead; stage: CrmStage | undefined }) {
  const t = temperature(lead.score);
  const situation = { outcome: stage?.outcome ?? 'open', stageCode: stage?.code ?? null, lostPending: lead.lost_pending, followUpAt: lead.next_follow_up_at };
  return (
    <section className={card}>
      <span className={label}>Lead score</span>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 text-xl font-bold text-slate-900" style={{ borderColor: t.colour }}>{lead.score}</div>
        <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <div><dt className="text-xs text-slate-400">Temperature</dt><dd className="font-semibold" style={{ color: t.colour }}>{t.label}</dd></div>
          <div><dt className="text-xs text-slate-400">Buying chance (indicative)</dt><dd className="font-semibold text-slate-800">{buyingChance(lead.score)}</dd></div>
          <div><dt className="text-xs text-slate-400">Follow-up priority</dt><dd className="font-semibold text-slate-800">{followUpPriority(lead.score, situation)}</dd></div>
          <div><dt className="text-xs text-slate-400">Next action</dt><dd className="font-semibold text-slate-800">{nextAction(situation)}</dd></div>
        </dl>
      </div>
    </section>
  );
}
