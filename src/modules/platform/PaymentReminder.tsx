// Customer Directory -> WhatsApp a company about its payment. The message opens ready-typed in the owner's own
// WhatsApp; the owner presses Send. The wording is the owner's and is remembered for next time.

import { useEffect, useState } from 'react';
import { PAYMENT_REMINDER_WORDING_PREF, loadPreference, readCachedPreference, savePreference } from '../../services/userPreference/userPreferenceService';
import { readCountryCode, whatsappLink, whatsappNumber } from '../../utils/whatsapp';
import type { DirectoryRow } from '../../repositories/platform/customerDirectoryRepository';

const SUGGESTED = 'Hi {name},\n\nThis is a reminder about the payment for the {plan} plan of {company}. Plan expiry date: {date}.\n\nPlease make the payment to continue without a break. Thank you.';

export default function PaymentReminder({ row }: { row: DirectoryRow }) {
  const [message, setMessage] = useState(() => readCachedPreference(PAYMENT_REMINDER_WORDING_PREF)?.message ?? SUGGESTED);

  useEffect(() => {
    let alive = true;
    void loadPreference(PAYMENT_REMINDER_WORDING_PREF).then((saved) => { if (alive && saved) setMessage(saved.message); });
    return () => { alive = false; };
  }, []);

  const admin = row.admins.find((a) => whatsappNumber(a.mobile, readCountryCode()));
  const number = whatsappNumber(admin?.mobile, readCountryCode()) ?? whatsappNumber(row.company_phone, readCountryCode());
  const date = row.end_date ? new Date(row.end_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
  const text = message
    .split('{name}').join(admin?.name.split(' ')[0] ?? 'there')
    .split('{company}').join(row.company_name)
    .split('{plan}').join(row.plan_name ?? 'current')
    .split('{date}').join(date);

  return (
    <div className="mt-3 rounded-xl bg-emerald-50 p-3">
      <label className="block text-xs font-semibold text-slate-700">WhatsApp payment reminder
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-normal" />
      </label>
      <p className="mt-1 text-[11px] text-slate-500">{'{name}'}, {'{company}'}, {'{plan}'} and {'{date}'} are filled in for each company.</p>
      {number
        ? <a href={whatsappLink(number, text)} target="_blank" rel="noreferrer" onClick={() => void savePreference(PAYMENT_REMINDER_WORDING_PREF, { title: '', message })}
            className="mt-2 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700">💬 Send on WhatsApp</a>
        : <p className="mt-2 text-xs font-semibold text-amber-700">No mobile number for this company. Add it to the admin or the company details.</p>}
    </div>
  );
}
