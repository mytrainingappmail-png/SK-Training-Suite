import { useState } from 'react';
import { saveLead } from '../../repositories/crm/crmRepository';
import { LEAD_COLUMNS, type LeadKey } from '../../utils/crmImport';
import type { CrmLead, CrmOption, LeadFields, OptionKind } from '../../types/crm';
import { errorBox, errorText, field, ghost, label, primary } from './ui';

const CHOICES: Partial<Record<LeadKey, OptionKind>> = {
  source: 'source', property_type: 'property_type', configuration: 'configuration', timeline: 'timeline',
  buyer_type: 'buyer_type', category: 'category', possession: 'possession', funding: 'funding',
};

const GROUPS: { title: string; keys: LeadKey[] }[] = [
  { title: 'Customer', keys: ['name', 'mobile', 'alt_mobile', 'email', 'city', 'location'] },
  { title: 'Enquiry', keys: ['source', 'campaign', 'project', 'preferred_location'] },
  { title: 'Requirement', keys: ['category', 'property_type', 'configuration', 'budget_min', 'budget_max', 'possession', 'timeline', 'buyer_type', 'funding', 'decision_maker'] },
  { title: 'Notes', keys: ['remarks'] },
];

const titleOf = (key: LeadKey) => LEAD_COLUMNS.find((c) => c.key === key)?.label ?? key;

interface Props {
  lead: CrmLead | null;
  options: CrmOption[];
  onClose: () => void;
  onSaved: (id: string) => void;
}

export default function LeadForm({ lead, options, onClose, onSaved }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(LEAD_COLUMNS.map(({ key }) => [key, lead?.[key] === null || lead?.[key] === undefined ? '' : String(lead[key])])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: LeadKey, value: string) => setValues((v) => ({ ...v, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await saveLead(lead?.id ?? null, values as unknown as Partial<LeadFields>));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  function control(key: LeadKey) {
    const kind = CHOICES[key];
    if (kind) {
      const list = options.filter((o) => o.kind === kind && o.active).map((o) => o.label);
      // a value that was imported or since hidden stays selectable, so saving never wipes it
      if (values[key] && !list.includes(values[key])) list.push(values[key]);
      return (
        <select className={field} value={values[key]} onChange={(e) => set(key, e.target.value)}>
          <option value="">-</option>
          {list.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      );
    }
    if (key === 'remarks') return <textarea className={field} rows={3} value={values[key]} onChange={(e) => set(key, e.target.value)} />;
    const number = key === 'budget_min' || key === 'budget_max';
    return (
      <input
        className={field}
        type={number ? 'number' : key === 'email' ? 'email' : key === 'mobile' || key === 'alt_mobile' ? 'tel' : 'text'}
        min={number ? 0 : undefined}
        required={key === 'name' || key === 'mobile'}
        value={values[key]}
        onChange={(e) => set(key, e.target.value)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-2 sm:p-6">
      <form onSubmit={submit} className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
        <h3 className="text-lg font-bold text-slate-900">{lead ? `Edit ${lead.lead_no}` : 'New lead'}</h3>
        {GROUPS.map((g) => (
          <fieldset key={g.title} className="mt-4">
            <legend className="mb-2 text-sm font-bold text-blue-700">{g.title}</legend>
            <div className={`grid gap-3 ${g.keys.length === 1 ? '' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
              {g.keys.map((key) => (
                <div key={key}>
                  <span className={label}>{titleOf(key)}{key === 'name' || key === 'mobile' ? ' *' : ''}</span>
                  {control(key)}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        {error && <p className={`${errorBox} mt-4`}>{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={ghost} onClick={onClose}>Cancel</button>
          <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving...' : 'Save lead'}</button>
        </div>
      </form>
    </div>
  );
}
