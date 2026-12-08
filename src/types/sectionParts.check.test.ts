import { describe, expect, it } from 'vitest';
import { cleanCheck, cleanParts, readParts, resolveParts } from './sectionParts';

const part = (check?: unknown) => ({ id: 'p2', title: 'Two', html: '<p>text</p>', ...(check ? { check } : {}) });
const main = { id: 'main', title: '', html: '' };

describe('quick check on a part', () => {
  it('is kept with the part and reaches the employee', () => {
    const check = { question: 'Which?', options: ['A', 'B'], answer: 1, why: 'Because.' };
    expect(resolveParts('<p>o</p>', [main, part(check)])[1].check).toEqual(check);
  });
  it('drops empty options and keeps the right one marked', () => {
    expect(cleanCheck({ question: ' Q ', options: ['', 'one', '', 'two'], answer: 3 })).toEqual({ question: 'Q', options: ['one', 'two'], answer: 1 });
  });
  it('is not saved while half written', () => {
    expect(cleanCheck({ question: 'Q', options: ['only', ''], answer: 0 })).toBeUndefined();
    expect(cleanCheck({ question: 'Q', options: ['a', 'b', ''], answer: 2 })).toBeUndefined();
    expect(cleanParts([main, part({ question: '', options: ['a', 'b'], answer: 0 })])[1].check).toBeUndefined();
  });
  it('stays in the editor while half written', () => {
    expect(readParts([part({ question: 'Q', options: [], answer: 0 })])[0].check?.question).toBe('Q');
  });
});
