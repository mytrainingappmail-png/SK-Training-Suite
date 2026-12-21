// A long script is spoken in parts (the voice service takes about 4000 letters at a time) and the parts are joined into one
// sound, so the owner never has to split a long call or lesson by hand.

export const MAX_SCRIPT_CHARS = 12000;
const PART = 3500;

/** The script cut into pieces of at most `max` letters. A cut falls between lines (turns of the call); a single very long line
 * is cut after a full stop, and the speaker's name is kept on each piece. */
export function splitForSpeech(script: string, max = PART): string[] {
  const parts: string[] = [];
  let current = '';
  const push = (line: string) => {
    if (current && current.length + line.length + 1 > max) { parts.push(current); current = ''; }
    current += (current ? '\n' : '') + line;
  };
  for (const raw of script.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (raw.length <= max) { push(raw); continue; }
    const who = raw.match(/^(caller|client)\s*:\s*/i)?.[0] ?? '';
    let chunk = '';
    for (const sentence of raw.slice(who.length).split(/(?<=[.!?।])\s+/)) {
      if (chunk && who.length + chunk.length + sentence.length + 1 > max) { push(who + chunk); chunk = ''; }
      chunk += (chunk ? ' ' : '') + sentence;
    }
    if (chunk) push(who + chunk);
  }
  if (current) parts.push(current);
  return parts;
}

/** Groups of positions so each group holds at most `maxChars` letters of text (and `maxItems` items). */
export function batchesOf(texts: string[], maxChars = 5000, maxItems = 60): number[][] {
  const out: number[][] = [];
  let group: number[] = [];
  let size = 0;
  texts.forEach((t, i) => {
    if (group.length && (size + t.length > maxChars || group.length >= maxItems)) { out.push(group); group = []; size = 0; }
    group.push(i);
    size += t.length;
  });
  if (group.length) out.push(group);
  return out;
}
