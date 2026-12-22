import { describe, expect, it } from 'vitest';
import { duration, googleCalendarLink, icsFile, isMeeting } from '../crmWork';

const event = { title: 'Site visit: Asha, 3 BHK', start: '2026-12-23T06:00:00.000Z', location: 'Sector 65; Gurugram', remindMinutes: 45 };

describe('crm calendar', () => {
  it('builds a one hour Google Calendar link', () => {
    const url = new URL(googleCalendarLink(event));
    expect(url.searchParams.get('dates')).toBe('20261223T060000Z/20261223T070000Z');
    expect(url.searchParams.get('text')).toBe(event.title);
  });
  it('escapes commas and semicolons and sets the reminder', () => {
    const ics = icsFile(event, 'abc', new Date('2026-12-22T00:00:00Z'));
    expect(ics).toContain('SUMMARY:Site visit: Asha\\, 3 BHK');
    expect(ics).toContain('LOCATION:Sector 65\\; Gurugram');
    expect(ics).toContain('TRIGGER:-PT45M');
  });
  it('knows meetings and call length', () => {
    expect(isMeeting('vc')).toBe(true);
    expect(isMeeting('call_back')).toBe(false);
    expect(duration(125)).toBe('2m 5s');
    expect(duration(null)).toBe('');
  });
});
