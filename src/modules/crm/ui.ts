// Shared look and small helpers for the CRM screens.

export const field = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200';
export const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
export const ghost = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
export const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
export const label = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
export const errorBox = 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700';

export const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export const money = (value: number | null) => (value === null || value === undefined ? '' : Number(value).toLocaleString('en-IN'));

export const budget = (from: number | null, to: number | null) => [money(from), money(to)].filter(Boolean).join(' - ');

export const overdue = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now();

/** WhatsApp needs the country code: a bare 10-digit number gets the company's own. */
export const whatsappLink = (mobile: string, countryCode: string) => {
  const digits = mobile.replace(/\D/g, '');
  return `https://wa.me/${digits.length === 10 ? countryCode + digits : digits}`;
};

/** For a date-and-time box: this device's clock, without the time zone. */
export const localInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function downloadCalendar(ics: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'meeting.ics';
  a.click();
  URL.revokeObjectURL(url);
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');
