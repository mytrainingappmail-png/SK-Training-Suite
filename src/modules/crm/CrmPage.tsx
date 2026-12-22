// Lead CRM: a premium section inside the same app and login.

import { useCallback, useEffect, useRef, useState } from 'react';
import SectionHeroBanner from '../../components/learning/SectionHeroBanner';
import { getCrmAccess, getSettings, listAlerts, listLostRequests, listOptions, listPeople, listStages } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmOption, CrmPerson, CrmSettings, CrmStage } from '../../types/crm';
import Alerts from './Alerts';
import Approvals from './Approvals';
import { canDecide } from './lostRules';
import CrmSettingsTab from './CrmSettingsTab';
import LeadDetail from './LeadDetail';
import Pipeline from './Pipeline';
import TaskList from './TaskList';
import ImportLeads from './ImportLeads';
import LeadList from './LeadList';
import { card, errorBox, errorText } from './ui';

type Tab = 'leads' | 'pipeline' | 'tasks' | 'approvals' | 'alerts' | 'import' | 'settings';
const CHECK_EVERY_MS = 60_000;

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

  // a lead opened from the board, the task list or an alert
  const [openId, setOpenId] = useState('');
  const [version, setVersion] = useState(0);
  const seen = useRef(0);
  const [waiting, setWaiting] = useState(0);
  const access = data?.access;
  useEffect(() => {
    if (!access || (access.role !== 'admin' && !access.has_team)) return;
    listLostRequests(access.company_id, { pendingOnly: true })
      .then((rows) => setWaiting(rows.filter((r) => canDecide(r, access, r.lead?.owner_id)).length))
      .catch(() => undefined);
  }, [access, version]);
  const refreshUnread = useCallback(async () => {
    try {
      const access = await getCrmAccess();
      setData((d) => (d && access.role ? { ...d, access } : d));
    } catch { /* offline for a moment: try again next time */ }
  }, []);

  // keep the number on the menu in step with what is shown here
  const unread = data?.access.unread;
  useEffect(() => {
    if (unread !== undefined) window.dispatchEvent(new CustomEvent('crm-alerts', { detail: unread }));
  }, [unread]);

  // while the CRM is open, look for new alerts and show them as browser alerts if allowed
  useEffect(() => {
    const timer = setInterval(async () => {
      await refreshUnread();
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const fresh = (await listAlerts().catch(() => [])).filter((a) => !a.read_at && a.id > seen.current);
      if (seen.current) fresh.slice(0, 3).forEach((a) => { try { new Notification(a.title, { body: a.body ?? '' }); } catch { /* phones allow this only from the app */ } });
      if (fresh.length) seen.current = Math.max(...fresh.map((a) => a.id));
      else seen.current = seen.current || 1;
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [refreshUnread]);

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
    { id: 'pipeline', label: 'Pipeline' },
    { id: 'tasks', label: 'Tasks & Meetings' },
    ...(isAdmin || data.access.has_team ? [{ id: 'approvals' as Tab, label: waiting ? `Approvals (${waiting})` : 'Approvals' }] : []),
    { id: 'alerts', label: data.access.unread ? `Alerts (${data.access.unread})` : 'Alerts' },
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
      {tab === 'pipeline' && <Pipeline {...data} onOpenLead={setOpenId} version={version} />}
      {tab === 'approvals' && <Approvals access={data.access} people={data.people} onOpenLead={setOpenId} onChanged={() => setVersion((v) => v + 1)} version={version} />}
      {tab === 'tasks' && <TaskList access={data.access} people={data.people} onOpenLead={setOpenId} version={version} />}
      {tab === 'alerts' && <Alerts onOpenLead={setOpenId} onRead={() => void refreshUnread()} version={data.access.unread} />}
      {tab === 'import' && isAdmin && <ImportLeads people={data.people} />}
      {tab === 'settings' && isAdmin && <CrmSettingsTab {...data} reload={load} />}
      {openId && <LeadDetail leadId={openId} {...data} onClose={() => setOpenId('')} onChanged={() => setVersion((v) => v + 1)} />}
    </div>
  );
}
