// The Indian-accent voices offered in the Audio window and in Video Studio: [voice id, name shown]. The id is a Google voice
// and must also be listed in supabase/functions/call-audio/index.ts. Two women and two men are deliberately very different
// (a deep mature one and a heavy gravelly one), so a conversation never sounds like one person talking twice.
export const VOICES: [string, string][] = [
  ['Kore', 'Woman 1 - clear and firm'],
  ['Gacrux', 'Woman 2 - deep and mature'],
  ['Aoede', 'Woman 3 - light and easy'],
  ['Sulafat', 'Woman 4 - warm and soft'],
  ['Charon', 'Man 1 - calm and steady'],
  ['Algenib', 'Man 2 - heavy and gravelly'],
  ['Orus', 'Man 3 - firm and direct'],
  ['Fenrir', 'Man 4 - lively and expressive'],
];
