// Call, WhatsApp and Email. WhatsApp and email open the person's own apps with a ready message; nothing is sent from here.

import { useState } from 'react';
import { getCompanyName, listTasks, listTemplates } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLead, CrmTemplate } from '../../types/crm';
import { fillTemplate, type MessageValues } from '../../utils/crmMessages';
import { errorBox, errorText, ghost, primary, whatsappLink } from './ui';

interface Props {
  lead: CrmLead;
  access: CrmAccess;
  agent: string;
  countryCode: string;
}

export default function MessageButtons({ lead, access, agent, countryCode }: Props) {
  const [open, setOpen] = useState<CrmTemplate['channel'] | ''>('');
  const [templates, setTemplates] = useState<CrmTemplate[]>([]);
  const [values, setValues] = useState<MessageValues>({});
  const [error, setError] = useState('');
  const chat = whatsappLink(lead.mobile, countryCode);

  async function show(channel: CrmTemplate['channel']) {
    if (open === channel) {
      setOpen('');
      return;
    }
    setOpen(channel);
    setError('');
    try {
      const [list, company, meetings] = await Promise.all([
        listTemplates(),
        getCompanyName(access.company_id),
        listTasks(access.company_id, { leadId: lead.id, assignees: null, show: 'open', meetingsOnly: true, page: 0, pageSize: 1 }),
      ]);
      const next = meetings.rows[0];
      const when = next ? new Date(next.due_at) : null;
      setTemplates(list);
      setValues({
        name: lead.name,
        project: lead.project ?? '',
        configuration: lead.configuration ?? '',
        date: when?.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        time: when?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
        place: next?.location ?? '',
        link: next?.meeting_link ?? '',
        agent,
        company,
      });
    } catch (e) {
      setError(errorText(e));
    }
  }

  const link = (t: CrmTemplate) => {
    const body = fillTemplate(t.body, values);
    return t.channel === 'whatsapp'
      ? `${chat}?text=${encodeURIComponent(body)}`
      : `mailto:${lead.email}?subject=${encodeURIComponent(fillTemplate(t.subject ?? '', values))}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <a className={`${primary} text-center`} href={`tel:${lead.mobile}`}>Call</a>
        <button type="button" className="rounded-lg bg-emerald-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-emerald-700" onClick={() => void show('whatsapp')}>WhatsApp</button>
        <button type="button" className={ghost} disabled={!lead.email} title={lead.email ? '' : 'No email on this lead'} onClick={() => void show('email')}>Email</button>
      </div>
      {open && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2">
          {error && <p className={errorBox}>{error}</p>}
          <a className="block rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50" target="_blank" rel="noreferrer"
            href={open === 'whatsapp' ? chat : `mailto:${lead.email}`} onClick={() => setOpen('')}>
            {open === 'whatsapp' ? 'Open chat without a message' : 'New email without a message'}
          </a>
          {templates.filter((t) => t.channel === open && t.active).map((t) => (
            <a key={t.id} className="block rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50" href={link(t)} target="_blank" rel="noreferrer" onClick={() => setOpen('')}>
              {t.name}
            </a>
          ))}
          <p className="px-2 pt-1 text-xs text-slate-400">You can change the message before you send it.</p>
        </div>
      )}
    </div>
  );
}
