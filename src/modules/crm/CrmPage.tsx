// Lead CRM: a premium section inside the same app and login.

import { useCallback, useEffect, useState } from 'react';
import SectionHeroBanner from '../../components/learning/SectionHeroBanner';
import { getCrmAccess, getSettings, listOptions, listPeople, listStages } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmOption, CrmPerson, CrmSettings, CrmStage } from '../../types/crm';
import CrmSettingsTab from './CrmSettingsTab';
import ImportLeads from './ImportLeads';
import LeadList from './LeadList';
import { card, errorBox, errorText } from './ui';

type Tab = 'leads' | 'import' | 'settings';

interface Lookups {
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
}

export default function CrmPage() {
  const [tab, setTab] = useState<Tab>('leads');
  const [data, setData] = useState<Lookups | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const access = await getCrmAccess();
      if (!access.role) {
        setBlocked(true);
        return;
      }
      const [people, stages, options, settings] = await Promise.all([listPeople(), listStages(), listOptions(), getSettings(access.company_id)]);
      setData({ access, people, stages, options, settings });
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (blocked) {
    return (
      <div className={`${card} mx-auto max-w-lg text-center`}>
        <p className="font-bold text-slate-900">Lead CRM is not available</p>
        <p className="text-sm text-slate-500">It is a premium add-on. Ask your company admin to give you access.</p>
      </div>
    );
  }
  if (!data) return error ? <p className={errorBox}>{error}</p> : <p className="py-10 text-center text-sm text-slate-500">Loading CRM...</p>;

  const isAdmin = data.access.role === 'admin';
  const tabs: { id: Tab; label: string }[] = [
    { id: 'leads', label: 'Leads' },
    ...(isAdmin ? [{ id: 'import' as Tab, label: 'Import' }, { id: 'settings' as Tab, label: 'Team & Settings' }] : []),
  ];

  return (
    <div className="space-y-4">
      <SectionHeroBanner title="Lead CRM" subtitle="Your leads, follow-ups and sales stages" />
      {tabs.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => { setTab(t.id); void load(); }}
              className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold ${tab === t.id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500'}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {error && <p className={errorBox}>{error}</p>}
      {tab === 'leads' && <LeadList {...data} />}
      {tab === 'import' && isAdmin && <ImportLeads people={data.people} />}
      {tab === 'settings' && isAdmin && <CrmSettingsTab {...data} reload={load} />}
    </div>
  );
}
