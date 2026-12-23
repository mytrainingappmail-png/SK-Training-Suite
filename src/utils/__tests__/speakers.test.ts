import { describe, expect, it } from 'vitest';
import { genderOfName, normalizeSpeakers, readScript } from '../longScript';

describe('normalizeSpeakers', () => {
  it('turns Customer / Agent names into Client / Caller', () => {
    expect(normalizeSpeakers('Agent: Hello sir\nCustomer: Yes, tell me')).toBe('Caller: Hello sir\nClient: Yes, tell me');
  });
  it('handles bold and bracket styles', () => {
    expect(normalizeSpeakers('**Sales Executive:** Good morning\n**Customer (Rahul):** Hi')).toBe('Caller: Good morning\nClient: Hi');
  });
  it('keeps Caller / Client as they are', () => {
    expect(normalizeSpeakers('Caller: A\nClient: B')).toBe('Caller: A\nClient: B');
  });
  it('treats two made-up names as the two people, first one is the caller', () => {
    expect(normalizeSpeakers('Rahul: Hello\nPriya: Hi\nRahul: Bye')).toBe('Caller: Hello\nClient: Hi\nCaller: Bye');
  });
  it('makes the wife a third person when the client is there too', () => {
    expect(normalizeSpeakers('Agent: Hello\nCustomer: Yes\nWife: Ask them\nCustomer\'s Husband: Hm')).toBe('Caller: Hello\nClient: Yes\nFamily: Ask them\nFamily: Hm');
    expect(normalizeSpeakers('Client: Listen\nWife: What')).toBe('Client: Listen\nFamily: What');
    expect(normalizeSpeakers('Rahul: Hi\nAmit: Yes\nWife: Who is it')).toBe('Caller: Hi\nClient: Yes\nFamily: Who is it');
  });
  it('gives husband and wife their own voices when no line says Client', () => {
    const t = '**Salesperson:** Welcome\n**Wife:** Hello\n**Husband:** Connectivity matters';
    expect(normalizeSpeakers(t)).toBe('Caller: Welcome\nFamily: Hello\nClient: Connectivity matters');
    expect(readScript(t).people).toEqual({ Caller: ['Salesperson'], Client: ['Husband'], Family: ['Wife'] });
  });
  it('reads a pasted ChatGPT answer: marks, headings, stage directions and tips are not spoken', () => {
    const r = readScript([
      "Here is your script:", '', '## Scene: First visit', '**Salesperson:** (smiling) Welcome, **sir and ma’am**.', 'Please sit.', '',
      '**Husband:**', 'Connectivity matters.', '', '*(Wife looks at the brochure)*', '**Wife:** Is it safe? *(pauses)* For children.', '',
      '---', '**Key learnings:**', '- Ask questions first',
    ].join('\n'));
    expect(r.spoken).toBe('Caller: Welcome, sir and ma’am. Please sit.\nClient: Connectivity matters.\nFamily: Is it safe? For children.');
    expect(r.shown.split('\n')[1]).toBe('Husband: Connectivity matters.');
    expect(r.skipped).toEqual(['Here is your script:', 'Scene: First visit', '(Wife looks at the brochure)', 'Key learnings:', 'Ask questions first']);
  });
  it('understands names with the role in brackets, Mr. and Mrs., and three made-up names', () => {
    expect(readScript('Neha (Salesperson): Hi\nRahul (Husband): Yes\nPooja (Wife): Ok').people).toEqual({ Caller: ['Salesperson'], Client: ['Husband'], Family: ['Wife'] });
    expect(normalizeSpeakers('Salesperson: Hi\nMrs. Sharma: Yes\nMr. Sharma: Ok')).toBe('Caller: Hi\nFamily: Yes\nClient: Ok');
    expect(normalizeSpeakers('Neha: Hi\nAmit: Yes\nPooja: Ok')).toBe('Caller: Hi\nClient: Yes\nFamily: Ok');
  });
  it('says which names have to share a voice', () => {
    expect(readScript('Salesperson: a\nHusband: b\nWife: c\nSon: d').people.Family).toEqual(['Wife', 'Son']);
  });
  it('knows who is a man and who a woman', () => {
    expect(['Husband', 'Wife', 'Sales person', 'Client', 'Mr. Sharma', 'Mrs. Sharma', 'Manager'].map(genderOfName)).toEqual(['Man', 'Woman', '', '', 'Man', 'Woman', '']);
  });
  it('treats a wife talking to the caller alone as the client', () => {
    expect(normalizeSpeakers('Caller: Hello madam\nWife: Yes')).toBe('Caller: Hello madam\nClient: Yes');
  });
  it('leaves a lesson with Note: / Tip: lines and plain text alone', () => {
    const t = 'Note: read this first.\nTip: smile while you speak.\nThe rest is plain.';
    expect(normalizeSpeakers(t)).toBe(t);
  });
  it('keeps unlabelled lines (continuation) unchanged', () => {
    expect(normalizeSpeakers('Customer: first part\nsecond part')).toBe('Client: first part\nsecond part');
  });
});
