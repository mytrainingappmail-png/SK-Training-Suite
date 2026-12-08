import { describe, expect, it } from 'vitest';
import { pickIndianVoice, speechLanguage, splitForSpeech } from './readAloud';

const voice = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;

describe('read aloud', () => {
  it('chooses the language from the script', () => {
    expect(speechLanguage('Welcome to the company')).toBe('en-IN');
    expect(speechLanguage('कंपनी में आपका स्वागत है, our team')).toBe('hi-IN');
  });
  it('prefers an Indian voice and never a foreign one', () => {
    const voices = [voice('US', 'en-US'), voice('Ravi', 'en-IN'), voice('Google हिन्दी', 'hi_IN')];
    expect(pickIndianVoice(voices, 'en-IN')?.name).toBe('Ravi');
    expect(pickIndianVoice(voices, 'hi-IN')?.name).toBe('Google हिन्दी');
    expect(pickIndianVoice([voice('US', 'en-US')], 'en-IN')).toBeNull();
  });
  it('splits into short pieces without losing words', () => {
    const long = `${'alpha beta '.repeat(60)}. Short one.`;
    const pieces = splitForSpeech(long, 100);
    expect(pieces.every((p) => p.length <= 100)).toBe(true);
    expect(pieces.join(' ').split(/\s+/).filter((w) => w === 'alpha').length).toBe(60);
    expect(pieces[pieces.length - 1]).toBe('Short one.');
  });
});
