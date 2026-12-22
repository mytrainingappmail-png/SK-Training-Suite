// What is connected and what is not. Nothing here pretends to send or receive when no account is connected.

import { useCallback, useEffect, useState } from 'react';
import {
  getWebsiteForm, listIntakeLog, listTemplates, newWebsiteKey, publicApi, saveTemplate, setWebsiteForm, testWebsiteKey,
} from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmTemplate, IntakeLogRow, WebsiteForm } from '../../types/crm';
import { websiteFormCode } from '../../utils/crmMessages';
import { card, dateTime, errorBox, errorText, field, ghost, label, primary } from './ui';

const OTHERS = [
  { name: 'WhatsApp Business API', now: 'The WhatsApp button opens your own WhatsApp with a ready message.', needs: 'A WhatsApp Business provider account (Meta or a partner) with approved message templates.' },
  { name: 'Calling / telephony', now: 'The Call button uses the phone dialer. You log the call yourself.', needs: 'A cloud-calling provider account for automatic call logs and recordings.' },
  { name: 'Google Calendar (automatic sync)', now: 'Each task has "Google Calendar" and "Calendar file" buttons.', needs: 'A Google Cloud project with Calendar access, and each user allowing it.' },
  { name: 'Automatic email reminders', now: 'Reminders show inside the CRM; the Email button opens your mail app.', needs: 'A verified sending domain on an email service.' },
  { name: 'Facebook and Google lead ads (direct)', now: 'Send them through Pabbly or Zapier using your website key.', needs: 'Your ad account access for a direct connection.' },
];

const Badge = ({ on, text }: { on: boolean; text: string }) => (
  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${on ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{text}</span>
);

export default function IntegrationsTab({ access }: { access: CrmAccess }) {
  const [form, setForm] = useState<WebsiteForm | null>(null);
  const [log, setLog] = useState<IntakeLogRow[]>([]);
  const [templates, setTemplates] = useState<CrmTemplate[]>([]);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [f, l, t] = await Promise.all([getWebsiteForm(access.company_id), listIntakeLog(access.company_id), listTemplates()]);
      setForm(f);
      setLog(l);
      setTemplates(t);
    } catch (e) {
      setError(errorText(e));
    }
  }, [access.company_id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function run(action: () => Promise<unknown>, done = '') {
    setError('');
    setNote('');
    try {
      await action();
      setNote(done);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  }

  const code = key ? websiteFormCode(publicApi().url, publicApi().key, key) : '';

  return (
    <div className="space-y-4">
      {error && <p className={errorBox}>{error}</p>}
      {note && <p className="text-sm font-semibold text-emerald-700">{note}</p>}

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">Website enquiry form</h3>
          <Badge on={!!form?.enabled} text={form?.enabled ? (form.last_received_at ? 'Connected' : 'Ready') : 'Not connected'} />
        </div>
        <p className="text-sm text-slate-500">
          Enquiries from your website (or from Pabbly / Zapier) become leads here. A repeated number is noted on the old lead.
          {form?.last_received_at ? ` Last lead received: ${dateTime(form.last_received_at)}.` : ''}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={primary}
            onClick={() => { if (!form || window.confirm('Make a new key? The old form stops working until you put the new code on your website.')) void run(async () => setKey(await newWebsiteKey())); }}>
            {form ? 'Make a new key' : 'Set up website form'}
          </button>
          {form && <button type="button" className={ghost} onClick={() => void run(() => setWebsiteForm(!form.enabled))}>{form.enabled ? 'Switch off' : 'Switch on'}</button>}
        </div>
        {key && (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-semibold text-amber-700">Copy this now. The key is shown only once.</p>
            <span className={label}>Your website key</span>
            <input readOnly className={field} value={key} onFocus={(e) => e.target.select()} />
            <span className={label}>Code for your website person</span>
            <textarea readOnly className={`${field} font-mono !text-xs`} rows={8} value={code} onFocus={(e) => e.target.select()} />
            <p className="text-xs text-slate-500">Anyone who can see your website's code can see this key. It can only add enquiries (at most 30 a minute). If someone misuses it, make a new key.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghost} onClick={() => void run(() => navigator.clipboard.writeText(code), 'Code copied.')}>Copy code</button>
              <button type="button" className={ghost} onClick={() => void run(() => testWebsiteKey(key), 'Test passed: the key works.')}>Test connection</button>
            </div>
          </div>
        )}
        {log.length > 0 && (
          <div className="mt-3">
            <span className={label}>Recent activity and errors</span>
            <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto text-sm">
              {log.map((l) => <li key={l.id} className={`py-1 ${l.ok ? 'text-slate-700' : 'text-red-600'}`}>{dateTime(l.at)} - {l.message}</li>)}
            </ul>
          </div>
        )}
      </section>

      {OTHERS.map((o) => (
        <section key={o.name} className={card}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900">{o.name}</h3>
            <Badge on={false} text="Not connected" />
          </div>
          <p className="text-sm text-slate-600">Now: {o.now}</p>
          <p className="text-sm text-slate-500">To connect, needed: {o.needs}</p>
        </section>
      ))}

      <section className={card}>
        <h3 className="font-bold text-slate-900">Ready messages</h3>
        <p className="mb-2 text-sm text-slate-500">Words in brackets are filled in by themselves: {'{name} {project} {configuration} {date} {time} {place} {link} {agent} {company}'}</p>
        <ul className="space-y-2">
          {templates.map((t) => <TemplateRow key={`${t.id}-${t.name}-${t.body}-${t.active}`} template={t} onSave={(fields) => run(() => saveTemplate(t.id, fields), 'Message saved.')} />)}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['whatsapp', 'email'] as const).map((channel) => (
            <button key={channel} type="button" className={ghost}
              onClick={() => void run(() => saveTemplate(null, { channel, name: `New ${channel === 'email' ? 'email' : 'WhatsApp'} message`, subject: '', body: 'Hello {name},' }))}>
              + {channel === 'email' ? 'Email' : 'WhatsApp'} message
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function TemplateRow({ template, onSave }: { template: CrmTemplate; onSave: (fields: Record<string, string>) => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: template.name, subject: template.subject ?? '', body: template.body, active: template.active });
  return (
    <li className="rounded-xl border border-slate-200 p-2">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left text-sm" onClick={() => setOpen(!open)}>
        <span className={`font-semibold ${template.active ? 'text-slate-800' : 'text-slate-400'}`}>{template.name}</span>
        <span className="text-xs text-slate-500">{template.channel === 'email' ? 'Email' : 'WhatsApp'}{template.active ? '' : ' - hidden'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <input className={field} aria-label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          {template.channel === 'email' && <input className={field} aria-label="Subject" placeholder="Subject" value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} />}
          <textarea className={field} rows={5} aria-label="Message" value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} />
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Shown to users</label>
          <button type="button" className={primary} onClick={() => onSave({ name: v.name, subject: v.subject, body: v.body, active: String(v.active) })}>Save message</button>
        </div>
      )}
    </li>
  );
}
