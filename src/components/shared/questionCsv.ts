// CSV for the questions of a test: question_text, option_a..option_d, correct_option (A-D), marks.
// Quoted cells may hold commas, quotes ("") and line breaks.

import { parseCsvRows } from './faqCsv';

export interface CsvQuestion { text: string; options: string[]; correctIndex: number; marks: number }

const HEADER = 'question_text,option_a,option_b,option_c,option_d,correct_option,marks';
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function csvToQuestions(text: string): CsvQuestion[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];
  const data = rows[0][0]?.trim().toLowerCase() === 'question_text' ? rows.slice(1) : rows;
  const out: CsvQuestion[] = [];
  for (const r of data) {
    const qText = (r[0] ?? '').trim();
    if (!qText) continue;
    const options = [r[1], r[2], r[3], r[4]].map((o) => (o ?? '').trim()).filter(Boolean);
    if (options.length < 2) continue;
    const letter = (r[5] ?? 'A').trim().toUpperCase();
    const idx = ['A', 'B', 'C', 'D'].indexOf(letter);
    const marks = Number(r[6]);
    out.push({ text: qText, options, correctIndex: idx >= 0 && idx < options.length ? idx : 0, marks: marks > 0 ? Math.floor(marks) : 1 });
  }
  return out;
}

export function questionsToCsv(list: CsvQuestion[]): string {
  return [HEADER, ...list.map((c) => {
    const opts = [0, 1, 2, 3].map((i) => q(c.options[i] ?? ''));
    return [q(c.text), ...opts, 'ABCD'[c.correctIndex] ?? 'A', String(c.marks)].join(',');
  })].join('\n');
}

export function sampleQuestionsCsv(): string {
  return [
    HEADER,
    `${q('What does RERA stand for?')},${q('Real Estate Regulatory Authority')},${q('Rural Estate Rules Act')},${q('Real Estate Revenue Agency')},${q('Registered Estate Rights Authority')},A,1`,
    `${q('Which area is the usable floor area inside the walls of a unit?')},${q('Super area')},${q('Carpet area')},${q('Built-up area')},${q('Plot area')},B,2`,
  ].join('\n');
}
