import { describe, expect, it } from 'vitest';
import { csvToFaqItems, faqItemsToCsv, parseCsvRows, sampleFaqCsv } from './faqCsv';
import { csvToQuestions, questionsToCsv, sampleQuestionsCsv } from './questionCsv';

describe('CSV import for FAQs and test questions', () => {
  it('reads quoted cells with commas, quotes and line breaks', () => {
    const rows = parseCsvRows('a,b\n"x, y","say ""hi""\nnext"\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'say "hi"\nnext']]);
  });

  it('FAQ: round trip keeps text, header optional, empty questions skipped', () => {
    const items = [{ question: 'What, exactly?', answer: 'A "quoted"\nanswer' }];
    expect(csvToFaqItems(faqItemsToCsv(items))).toEqual(items);
    expect(csvToFaqItems('Q1,A1\n,orphan\n')).toEqual([{ question: 'Q1', answer: 'A1' }]);
    expect(csvToFaqItems(sampleFaqCsv()).length).toBe(2);
  });

  it('questions: the sample reads back, correct letter and marks understood', () => {
    const list = csvToQuestions(sampleQuestionsCsv());
    expect(list.length).toBe(2);
    expect(list[1].correctIndex).toBe(1);
    expect(list[1].marks).toBe(2);
    expect(csvToQuestions(questionsToCsv(list))).toEqual(list);
  });

  it('questions: rows with fewer than two options are skipped, bad letter falls back to A', () => {
    const list = csvToQuestions('question_text,option_a,option_b,option_c,option_d,correct_option,marks\nOnly one,x,,,,A,1\nOk,x,y,,,Z,\n');
    expect(list).toEqual([{ text: 'Ok', options: ['x', 'y'], correctIndex: 0, marks: 1 }]);
  });
});
