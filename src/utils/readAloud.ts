// Reading a text aloud with the device's own voice (browser speech engine). We ask for an Indian voice: Indian English for
// English / Hinglish written in English letters, Hindi (India) for text written in Devanagari.

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

export function speechLanguage(text: string): 'hi-IN' | 'en-IN' {
  const devanagari = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return devanagari > latin * 0.4 ? 'hi-IN' : 'en-IN';
}

const norm = (lang: string) => lang.replace('_', '-').toLowerCase();
/** Voices that sound more natural come first. */
const quality = (v: SpeechSynthesisVoice) => (/natural|neural|online|google/i.test(v.name) ? 1 : 0);

/** The best Indian voice on this device for that language (the other Indian one as a second choice), or null. */
export function pickIndianVoice(voices: SpeechSynthesisVoice[], lang: 'hi-IN' | 'en-IN'): SpeechSynthesisVoice | null {
  const order = lang === 'hi-IN' ? ['hi-in', 'en-in'] : ['en-in', 'hi-in'];
  for (const wanted of order) {
    const found = voices.filter((v) => norm(v.lang) === wanted).sort((a, b) => quality(b) - quality(a));
    if (found.length > 0) return found[0];
  }
  return null;
}

/** Short pieces: long utterances get cut off in several browsers, and pausing can restart from the current piece. */
export function splitForSpeech(text: string, max = 180): string[] {
  const sentences = text.replace(/\r/g, '').split(/\n+|(?<=[.!?\u0964])\s+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out: string[] = [];
  for (const sentence of sentences) {
    let rest = sentence;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(' ', max);
      const at = cut > 0 ? cut : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}
