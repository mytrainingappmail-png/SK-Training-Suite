import { describe, expect, it } from 'vitest';
import { buildWeekRows, weekStart, weekSummaryText, weekTotals } from '../../services/weeklyReport/weeklyReportService';
import { reminderText, whatsappNumber } from '../whatsapp';

const people = [{ id: 'a', name: 'Asha', code: 'E1', branch: '' }, { id: 'b', name: 'Bala', code: 'E2', branch: '' }];
const start = weekStart(0, new Date(2026, 11, 13)); // a Sunday

describe('weekly report', () => {
  it('starts the week on Monday', () => {
    expect([start.getDate(), start.getDay()]).toEqual([7, 1]);
    expect(weekStart(-1, new Date(2026, 11, 13)).getDate()).toBe(30);
  });

  it('counts only this week, and who did nothing', () => {
    const at = (day: number) => new Date(2026, 11, day, 10).toISOString();
    const rows = buildWeekRows(people, [
      { employeeId: 'a', kind: 'passed', at: at(8) }, { employeeId: 'a', kind: 'lesson', at: at(9) },
      { employeeId: 'b', kind: 'lesson', at: at(1) }, { employeeId: 'zz', kind: 'lesson', at: at(8) },
    ], [{ employeeId: 'b', overdue: true }], start);
    expect(rows.map((r) => [r.name, r.passed, r.lessons, r.activeDays, r.overdue])).toEqual([['Asha', 1, 1, 2, 0], ['Bala', 0, 0, 0, 1]]);
    expect(weekTotals(rows)).toMatchObject({ people: 2, active: 1, passed: 1, overdue: 1 });
    expect(weekSummaryText(rows, 'x')).toContain('*No activity (1)*\nBala');
  });
});

describe('WhatsApp reminder', () => {
  it('adds the country code only to a local number', () => {
    expect(whatsappNumber('98765 43210', '91')).toBe('919876543210');
    expect(whatsappNumber('09876543210', '91')).toBe('919876543210');
    expect(whatsappNumber('+971 50 123 4567', '91')).toBe('971501234567');
    expect(whatsappNumber('12345', '91')).toBeNull();
    expect(whatsappNumber('', '91')).toBeNull();
  });

  it('names every pending test in one message', () => {
    expect(reminderText('Asha', 'Please finish "{test}".', ['RERA', 'Sales'])).toBe('Hi Asha,\n\nPlease finish "RERA, Sales".');
  });
});
