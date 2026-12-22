import { describe, expect, it } from 'vitest';
import type { CrmPerson } from '../../types/crm';
import { EMPTY_FILTERS, reportHtml, toCsv, toPayload } from '../crmReport';

const person = (id: string, manager: string, branch: string) => ({ id, name: id, manager_name: manager, branch_name: branch }) as CrmPerson;
const people = [person('a', 'Priya', 'Gurugram'), person('b', 'Priya', 'Noida'), person('c', 'Amit', 'Noida')];

describe('crm reports', () => {
  it('sends only what was filled in', () => {
    expect(toPayload(EMPTY_FILTERS, people, [])).toEqual({});
    expect(toPayload({ ...EMPTY_FILTERS, source: 'Website', intent: 'medium' }, people, [])).toEqual({ source: 'Website', score_min: '60', score_max: '79' });
  });
  it('combines the people filters', () => {
    expect(toPayload({ ...EMPTY_FILTERS, team_leader: 'Priya', branch: 'Noida' }, people, []).owners).toEqual(['b']);
    expect(toPayload({ ...EMPTY_FILTERS, department: 'Sales' }, people, [{ id: 'c', department: 'Sales', designation: null }]).owners).toEqual(['c']);
    expect(toPayload({ ...EMPTY_FILTERS, branch: 'Delhi' }, people, []).owners).toEqual([]);
  });
  it('makes files that cannot run formulas or markup', () => {
    expect(toCsv([['=1+1', '+91 98100 00000', 'say "hi"']])).toBe('"\'=1+1","+91 98100 00000","say ""hi"""');
    expect(reportHtml('<x>', [['<img src=x>']])).not.toContain('<img');
  });
});
