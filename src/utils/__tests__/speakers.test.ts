import { describe, expect, it } from 'vitest';
import { normalizeSpeakers } from '../longScript';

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
  it('leaves a lesson with Note: / Tip: lines and plain text alone', () => {
    const t = 'Note: read this first.\nTip: smile while you speak.\nThe rest is plain.';
    expect(normalizeSpeakers(t)).toBe(t);
  });
  it('keeps unlabelled lines (continuation) unchanged', () => {
    expect(normalizeSpeakers('Customer: first part\nsecond part')).toBe('Client: first part\nsecond part');
  });
});
