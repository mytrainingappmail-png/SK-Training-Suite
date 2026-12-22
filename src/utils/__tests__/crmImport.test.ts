import { describe, expect, it } from 'vitest';
import { buildRows, failedRowsCsv, guessMapping, mobileKey, previewProblems, templateCsv } from '../crmImport';

describe('lead file import', () => {
  it('matches common headings to lead fields, using each column once', () => {
    const map = guessMapping(['Name', 'Phone Number', 'Budget', 'Project', 'Something else']);
    expect([map.name, map.mobile, map.budget_min, map.project, map.budget_max, map.email]).toEqual([0, 1, 2, 3, -1, -1]);
  });

  it('understands the sample file it gives out', () => {
    const map = guessMapping(templateCsv().split(','));
    expect(Object.values(map).every((i) => i >= 0)).toBe(true);
    expect(new Set(Object.values(map)).size).toBe(Object.keys(map).length);
  });

  it('builds rows, keeps numbers as text and skips empty lines', () => {
    const map = guessMapping(['Name', 'Mobile']);
    expect(buildRows([['Name', 'Mobile'], ['Ravi', 9876543210], ['', null], [' Sita ', '']], map))
      .toEqual([{ name: 'Ravi', mobile: '9876543210' }, { name: 'Sita' }]);
  });

  it('counts what will be rejected', () => {
    expect(mobileKey('+91 98765-43210')).toBe('9876543210');
    expect(previewProblems([
      { name: 'A', mobile: '9876543210' }, { name: 'B', mobile: '+919876543210' }, { name: 'C', mobile: '12' }, { mobile: '9876500000' },
    ])).toEqual({ missingName: 1, badMobile: 1, repeated: 1 });
  });

  it('never hands back a cell that Excel would run as a formula', () => {
    const out = failedRowsCsv([{ row_no: 2, status: 'invalid', reason: 'x', data: { name: '=HYPERLINK("a")', mobile: '+91 98765 43210' } }]);
    expect(out).toContain('"\'=HYPERLINK(""a"")"');
    expect(out).toContain(',+91 98765 43210');
  });
});
