import { describe, expect, it } from 'vitest';
import { checkRoles, markLength, rolesByRules, rowParts } from '../../components/shared/autoDesign';

describe('design this page - the arrangement without AI', () => {
  it('finds the title, headings, points, steps, boxes and detail rows', () => {
    const lines = [
      'Handling price objections',
      'Why it happens',
      'Most clients compare the price with what they paid many years ago, not with the market today.',
      'Before you answer:',
      'Listen fully',
      'Ask what they compare with',
      '- Show the payment plan',
      'Step 1: Agree',
      'Step 2: Explain',
      'Tip: Smile while you speak',
      'Location: Gurgaon Sector 65',
      'Possession: December 2028',
    ];
    expect(rolesByRules(lines)).toEqual(['title', 'heading', 'text', 'subheading', 'bullet', 'bullet', 'bullet', 'step', 'step', 'tip', 'row', 'row']);
  });

  it('does not turn a conversation into a table', () => {
    expect(rolesByRules(['Customer: It is costly.', 'You: May I explain?', 'Customer: Go on.', 'You: Thank you.'])).toEqual(['text', 'text', 'text', 'text']);
  });

  it('leaves ordinary writing and gaps alone', () => {
    expect(rolesByRules(['This is a long sentence about a project which ends with a dot.', null, 'Another sentence.'])).toEqual(['text', 'text', 'text']);
  });
});

describe('design this page - the words stay the same', () => {
  it('takes off only the mark the design draws itself', () => {
    expect('- Call first'.slice(markLength('bullet', '- Call first'))).toBe('Call first');
    expect('2) Visit the site'.slice(markLength('number', '2) Visit the site'))).toBe('Visit the site');
    expect('Step 3: Close'.slice(markLength('step', 'Step 3: Close'))).toBe('Close');
    expect('Tip: Be on time'.slice(markLength('tip', 'Tip: Be on time'))).toBe('Be on time');
    expect(markLength('tip', 'Note: Be on time')).toBe(0);
    expect(markLength('text', '- Call first')).toBe(0);
    expect(markLength('heading', '1. Opening')).toBe(0);
  });

  it('splits "Label: value" but not a web address', () => {
    expect(rowParts('Price: 2.5 crore')).toMatchObject({ labelStart: 0, labelEnd: 5, valueStart: 7 });
    expect(rowParts('https://example.com')).toBeNull();
  });

  it('does not trust an AI answer that makes no sense', () => {
    expect(checkRoles(['x'.repeat(130), 'no colon here', 'Hello'], ['heading', 'row', 'banana'])).toEqual(['text', 'text', 'text']);
  });
});
