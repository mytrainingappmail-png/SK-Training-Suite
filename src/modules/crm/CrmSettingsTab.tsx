import { useState } from 'react';
import { saveExportRole, saveMember, saveOption, saveSettings, saveStage, saveVisitRule } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmOption, CrmPerson, CrmSettings, CrmStage, OptionKind } from '../../types/crm';
import CrmAutomation from './CrmAutomation';
import { card, errorBox, errorText, field, ghost, label, primary } from './ui';

const LISTS: { kind: OptionKind; label: string }[] = [
  { kind: 'source', label: 'Lead sources' },
  { kind: 'property_type', label: 'Property types' },
  { kind: 'configuration', label: 'Configurations' },
  { kind: 'timeline', label: 'Purchase timelines' },
  { kind: 'buyer_type', label: 'End user / investor' },
  { kind: 'category', label: 'Residential / commercial' },
  { kind: 'possession', label: 'Possession' },
  { kind: 'funding', label: 'Funding' },
  { kind: 'activity_outcome', label: 'Activity outcomes' },
  { kind: 'lost_reason', label: 'Closed Lost reasons' },
];

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
  reload: () => Promise<void>;
}

export default function CrmSettingsTab({ access, people, stages, options, settings, reload }: Props) {
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  const [rules, setRules] = useState(settings);
  const [kind, setKind] = useState<OptionKind>('source');
  const [newOption, setNewOption] = useState('');

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      await reload();
    } catch (e) {
      setError(errorText(e));
    }
  }

  const shown = people.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(find.trim().toLowerCase()));
  const list = options.filter((o) => o.kind === kind);
  const nextSort = (items: { sort: number }[]) => Math.max(0, ...items.map((i) => i.sort)) + 10;

  return (
    <div className="space-y-4">
      {error && <p className={errorBox}>{error}</p>}

      <section className={card}>
        <h3 className="font-bold text-slate-900">Who can use the CRM</h3>
        <p className="mb-2 text-sm text-slate-500">
          CRM user: sees own leads, and the leads of people who report to them (set "Reporting Manager" on the Employees screen). CRM admin: sees everything here.
          Company admins always have full access.
        </p>
        <input className={`${field} mb-2`} placeholder="Search employee" value={find} onChange={(e) => setFind(e.target.value)} />
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {shown.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 text-sm">
                <span className="block truncate font-semibold text-slate-800">{p.name}</span>
                <span className="text-xs text-slate-500">{p.code}{p.manager_name ? ` - reports to ${p.manager_name}` : ''}</span>
              </span>
              {p.is_company_admin ? <span className="text-xs font-semibold text-slate-500">Company admin</span> : (
                <select className={`${field} !w-40 shrink-0`} aria-label={`CRM access for ${p.name}`} value={p.crm_role ?? ''}
                  disabled={p.crm_role === 'admin' && !access.is_company_admin}
                  onChange={(e) => { const role = e.target.value; void run(() => saveMember(p.id, role === 'admin' ? 'admin' : 'member', role !== '')); }}>
                  <option value="">No access</option>
                  <option value="member">CRM user</option>
                  {(access.is_company_admin || p.crm_role === 'admin') && <option value="admin">CRM admin</option>}
                </select>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h3 className="mb-2 font-bold text-slate-900">Rules</h3>
        <label className="flex items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" checked={rules.team_leader_can_reassign} onChange={(e) => setRules({ ...rules, team_leader_can_reassign: e.target.checked })} />
          Team leaders can reassign leads within their own team
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" checked={rules.require_visit_for_completed} onChange={(e) => setRules({ ...rules, require_visit_for_completed: e.target.checked })} />
          "Site Visit Completed" and "Revisit Completed" need a visit marked as completed
        </label>
        <div className="mt-3 max-w-xs">
          <span className={label}>Who can download reports (Excel, CSV, PDF)</span>
          <select className={field} value={rules.export_role} onChange={(e) => setRules({ ...rules, export_role: e.target.value as CrmSettings['export_role'] })}>
            <option value="admin">CRM admins only</option>
            <option value="team_leader">CRM admins and team leaders</option>
            <option value="everyone">Everyone (only their own leads)</option>
          </select>
        </div>
        <div className="mt-3 max-w-[12rem]">
          <span className={label}>Country code for WhatsApp</span>
          <input className={field} inputMode="numeric" value={rules.country_code} onChange={(e) => setRules({ ...rules, country_code: e.target.value.replace(/\D/g, '') })} />
        </div>
        <button type="button" className={`${primary} mt-3`} onClick={() => run(async () => { await saveSettings(rules); await saveVisitRule(rules.require_visit_for_completed); await saveExportRole(rules.export_role); })}>Save rules</button>
      </section>

      <CrmAutomation access={access} people={people} settings={settings} reload={reload} />

      <section className={card}>
        <h3 className="font-bold text-slate-900">Sales stages</h3>
        <p className="mb-2 text-sm text-slate-500">Rename, recolour, reorder or hide. A new lead starts in the first stage.</p>
        <ul className="space-y-2">
          {stages.map((s) => <StageRow key={`${s.id}-${s.name}-${s.sort}-${s.active}-${s.colour}`} stage={s} onSave={(next) => run(() => saveStage(next))} />)}
        </ul>
        <button type="button" className={`${ghost} mt-3`}
          onClick={() => run(() => saveStage({ id: null, name: `New stage ${stages.length + 1}`, colour: '#64748B', sort: nextSort(stages), active: true }))}>
          + Add stage
        </button>
      </section>

      <section className={card}>
        <h3 className="mb-2 font-bold text-slate-900">Dropdown lists</h3>
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value as OptionKind)}>
          {LISTS.map((l) => <option key={l.kind} value={l.kind}>{l.label}</option>)}
        </select>
        <ul className="mt-2 flex flex-wrap gap-2">
          {list.map((o) => (
            <li key={o.id} className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${o.active ? 'border-slate-300 text-slate-800' : 'border-dashed border-slate-300 text-slate-400'}`}>
              {o.label}
              <button type="button" className="text-xs font-semibold text-blue-700" onClick={() => run(() => saveOption({ ...o, active: !o.active }))}>{o.active ? 'Hide' : 'Show'}</button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <input className={field} placeholder="New value" value={newOption} onChange={(e) => setNewOption(e.target.value)} />
          <button type="button" className={`${primary} whitespace-nowrap`} disabled={!newOption.trim()}
            onClick={() => run(async () => { await saveOption({ id: null, kind, label: newOption, sort: nextSort(list), active: true }); setNewOption(''); })}>Add value</button>
        </div>
      </section>
    </div>
  );
}

function StageRow({ stage, onSave }: { stage: CrmStage; onSave: (s: CrmStage) => void }) {
  const [draft, setDraft] = useState(stage);
  const changed = draft.name !== stage.name || draft.colour !== stage.colour || draft.sort !== stage.sort || draft.active !== stage.active;
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2">
      <input type="color" aria-label="Colour" className="h-9 w-10 cursor-pointer rounded border border-slate-300" value={draft.colour} onChange={(e) => setDraft({ ...draft, colour: e.target.value })} />
      <input className={`${field} min-w-[9rem] flex-1`} aria-label="Stage name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <input className={`${field} !w-20`} type="number" aria-label="Order" value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: Number(e.target.value) })} />
      <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Shown</label>
      <button type="button" className={ghost} disabled={!changed} onClick={() => onSave(draft)}>Save</button>
    </li>
  );
}
