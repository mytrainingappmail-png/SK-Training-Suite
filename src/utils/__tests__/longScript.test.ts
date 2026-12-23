import { describe, expect, it } from 'vitest';
import { batchesOf, splitForSpeech } from '../longScript';

describe('long script helpers', () => {
  it('keeps a short script in one piece', () => {
    expect(splitForSpeech('Caller: Hi\nClient: Hello')).toEqual(['Caller: Hi\nClient: Hello']);
  });

  it('cuts a long script between lines, never above the limit, and loses nothing', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `${i % 2 ? 'Client' : 'Caller'}: ${'word '.repeat(60).trim()} ${i}`);
    const parts = splitForSpeech(lines.join('\n'), 1000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 1000)).toBe(true);
    expect(parts.join('\n').split('\n')).toEqual(lines);
  });

  it('cuts one very long line after a full stop and keeps the speaker', () => {
    const long = `Caller: ${'This is a sentence. '.repeat(100).trim()}`;
    const parts = splitForSpeech(long, 500);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 500 && p.startsWith('Caller:'))).toBe(true);
  });

  it('never puts three people in one piece, and loses nothing', () => {
    const lines = ['Caller: a', 'Client: b', 'Family: c', 'Client: d', 'Family: e', 'Caller: f', 'Family: g'];
    const parts = splitForSpeech(lines.join('\n'));
    expect(parts).toEqual(['Caller: a\nClient: b', 'Family: c\nClient: d\nFamily: e', 'Caller: f\nFamily: g']);
  });

  it('groups texts by size and count', () => {
    expect(batchesOf(['a', 'b', 'c'], 5000, 2)).toEqual([[0, 1], [2]]);
    expect(batchesOf(['xxxx', 'yyyy', 'z'], 6)).toEqual([[0], [1, 2]]);
  });
});
