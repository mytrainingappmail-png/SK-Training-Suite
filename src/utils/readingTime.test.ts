import { describe, expect, it } from 'vitest';
import { autoMinutes, countWords, shareOfMinutes, wordsPerMinute } from './readingTime';

const text = (words: number) => `<p>${Array.from({ length: words }, () => 'word').join(' ')}</p>`;

describe('reading time', () => {
  it('counts words, not tags', () => {
    expect(countWords('<p class="a b">one&nbsp;two</p><p>three</p>')).toBe(3);
  });
  it('is exact for short texts and steps of 5 for long ones', () => {
    expect(autoMinutes([text(50)])).toBe(1);
    expect(autoMinutes([text(1400)])).toBe(7);
    expect(autoMinutes([text(2400)])).toBe(10);
    expect(autoMinutes([text(2000), text(1800)])).toBe(20);
  });
  it('gives nothing for an empty text', () => {
    expect(autoMinutes(['<p></p>', ''])).toBeNull();
  });
  it('follows the owner speed and ignores silly values', () => {
    expect(autoMinutes([text(1000)], 100)).toBe(10);
    expect(wordsPerMinute('150')).toBe(150);
    expect(wordsPerMinute('0')).toBe(200);
    expect(wordsPerMinute('abc')).toBe(200);
  });
  it('splits the total over the parts by length', () => {
    const parts = [text(100), text(300)];
    expect(shareOfMinutes(parts[0], parts, 20)).toBe(5);
    expect(shareOfMinutes(parts[1], parts, 20)).toBe(15);
  });
});
