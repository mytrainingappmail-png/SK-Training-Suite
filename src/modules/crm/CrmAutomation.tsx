// Team & Settings: automation rules, lead score weights and automatic lead distribution.

import { useEffect, useState } from 'react';
import { listAutomation, saveAutomation, saveScoring } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmAutomationRule, CrmPerson, CrmSettings, ScoreFactor } from '../../types/crm';
import { card, errorBox, errorText, field, label, primary } from './ui';

const RULES: { code: string; text: string; hours?: { label: string; standard: number } }[] = [
  { code: 'new_assigned', text: 'New lead assigned: alert the employee' },
  { code: 'reassigned', text: 'Lead reassigned: alert the new owner' },
  { code: 'untouched_sla', text: 'Lead not contacted in time: alert the team leader', hours: { label: 'Hours allowed', standard: 24 } },
  { code: 'followup_overdue', text: 'Follow-up overdue: remind the employee' },
  { code: 'high_intent', text: 'Lead becomes High Intent: alert the team leader' },
  { code: 'visit_reminder', text: 'Meeting or site visit coming up: send a reminder' },
  { code: 'visit_feedback', text: 'Site visit completed: make a feedback task' },
  { code: 'negotiation', text: 'Lead enters Negotiation: alert the team leader' },
  { code: 'lost_request', text: 'Closed Lost requested: alert the team leader' },
  { code: 'inactive', text: 'No activity for a long time: flag the lead', hours: { label: 'Hours without activity', standard: 168 } },
];

const FACTORS: { key: ScoreFactor; text: string }[] = [
  { key: 'budget', text: 'Budget fit' }, { key: 'engagement', text: 'Engagement' }, { key: 'buying', text: 'Buying signals' },
  { key: 'response', text: 'Response time' }, { key: 'timeline', text: 'Purchase timeline' }, { key: 'meeting', text: 'Meeting participation' },
  { key: 'visit', text: 'Site visit activity' }, { key: 'followup', text: 'Follow-up behaviour' },
];

export default function CrmAutomation({ access, people, settings, reload }: { access: CrmAccess; people: CrmPerson[]; settings: CrmSettings; reload: () => Promise<void> }) {
  const [rules, setRules] = useState<CrmAutomationRule[]>([]);
  const [weights, setWeights] = useState(settings.score_weights);
  const [auto, setAuto] = useState(settings.auto_assign_ids);
  const [error, setError] = useState('');

  useEffect(() => {
    listAutomation(access.company_id).then(setRules).catch((e) => setError(errorText(e)));
  }, [access.company_id]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      setRules(await listAutomation(access.company_id));
      await reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      {error && <p className={errorBox}>{error}</p>}
      <section className={card}>
        <h3 className="mb-2 font-bold text-slate-900">Automation rules</h3>
        <ul className="divide-y divide-slate-100">
          {RULES.map((r) => {
            const saved = rules.find((x) => x.code === r.code);
            const on = saved?.active ?? true;
            const hours = saved?.hours ?? r.hours?.standard ?? null;
            return (
              <li key={r.code} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={on} onChange={(e) => void run(() => saveAutomation(r.code, e.target.checked, saved?.hours ?? null))} /> {r.text}
                </label>
                {r.hours && (
                  <label className="flex items-center gap-2 text-xs text-slate-500">
                    {r.hours.label}
                    <input key={hours} type="number" min={1} max={2160} className={`${field} !w-24`} defaultValue={hours ?? ''}
                      onBlur={(e) => { const value = Number(e.target.value); if (value >= 1 && value !== hours) void run(() => saveAutomation(r.code, on, value)); }} />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">Lead score and lead distribution</h3>
        <p className="mb-2 text-sm text-slate-500">How much each thing counts in the 0-100 score.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FACTORS.map((f) => (
            <div key={f.key}>
              <span className={label}>{f.text}</span>
              <input type="number" min={0} max={100} className={field} value={weights[f.key]} onChange={(e) => setWeights({ ...weights, [f.key]: Number(e.target.value) })} />
            </div>
          ))}
        </div>
        <p className="mb-1 mt-4 text-sm font-semibold text-slate-800">Give new leads added by hand, turn by turn, to:</p>
        <div className="flex flex-wrap gap-2">
          {people.filter((p) => p.crm_role).map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-800">
              <input type="checkbox" checked={auto.includes(p.id)} onChange={(e) => setAuto(e.target.checked ? [...auto, p.id] : auto.filter((id) => id !== p.id))} /> {p.name}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">Nobody ticked = no automatic assigning. File imports are assigned on the Import screen.</p>
        <button type="button" className={`${primary} mt-3`} onClick={() => void run(() => saveScoring(weights, auto))}>Save score and distribution</button>
      </section>
    </>
  );
}
