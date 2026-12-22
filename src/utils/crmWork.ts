// Names for activity and task types, and "add to calendar" (works without any Google account set up in the app).

import type { ActivityType, TaskType } from '../types/crm';

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  outbound_call: 'Outbound Call', incoming_call: 'Incoming Call', whatsapp: 'WhatsApp Message', email: 'Email', f2f: 'F2F Meeting',
  vc: 'Virtual Meeting (VC)', site_visit: 'Site Visit', revisit: 'Site Visit Revisit', follow_up: 'Follow-up', negotiation: 'Negotiation',
  feedback: 'Customer Feedback', internal: 'Internal Discussion', other: 'Other Activity',
};

export const TASK_LABELS: Record<TaskType, string> = {
  call_back: 'Call Back', follow_up: 'Follow-up', f2f: 'F2F Meeting', vc: 'VC Meeting', site_visit: 'Site Visit', revisit: 'Revisit',
  send_documents: 'Send Documents', send_brochure: 'Send Brochure', negotiation_follow_up: 'Negotiation Follow-up',
  booking_follow_up: 'Booking Follow-up', custom: 'Custom Task',
};

export const MEETING_TYPES: TaskType[] = ['f2f', 'vc', 'site_visit', 'revisit'];

export const isMeeting = (type: TaskType) => MEETING_TYPES.includes(type);

export const duration = (seconds: number | null) => (seconds ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : '');

interface CalendarEvent {
  title: string;
  start: string;
  details?: string;
  location?: string;
  remindMinutes?: number;
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const ends = (start: string) => new Date(new Date(start).getTime() + 60 * 60000);

export function googleCalendarLink(e: CalendarEvent): string {
  const params = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(new Date(e.start))}/${stamp(ends(e.start))}` });
  if (e.details) params.set('details', e.details);
  if (e.location) params.set('location', e.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const escapeIcs = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** A calendar file for phone and desktop calendars, with its own reminder. */
export function icsFile(e: CalendarEvent, uid: string, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CRM//Tasks//EN', 'BEGIN:VEVENT',
    `UID:${uid}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(new Date(e.start))}`, `DTEND:${stamp(ends(e.start))}`,
    `SUMMARY:${escapeIcs(e.title)}`,
    ...(e.details ? [`DESCRIPTION:${escapeIcs(e.details)}`] : []),
    ...(e.location ? [`LOCATION:${escapeIcs(e.location)}`] : []),
    'BEGIN:VALARM', `TRIGGER:-PT${e.remindMinutes ?? 30}M`, 'ACTION:DISPLAY', `DESCRIPTION:${escapeIcs(e.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}
