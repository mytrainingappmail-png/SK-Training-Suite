// A long script is spoken in parts (the voice service takes about 4000 letters at a time) and the parts are joined into one
// sound, so the owner never has to split a long call or lesson by hand.

export const MAX_SCRIPT_CHARS = 12000;
const PART = 3500;
/** Letters sent in one Hinglish rewrite: small enough for the AI to answer well inside its time limit. */
export const HINGLISH_BATCH = 1500;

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

// ---- who is speaking --------------------------------------------------------------------------------------------------
// The voice service only knows "Caller:" and "Client:". A script typed with other names ("Customer:", "Sales Executive:",
// "Agent:" ...) used to have the name read out loud before every line, so the names are changed to Caller / Client first.
const CLIENT_NAMES = new Set(['client', 'customer', 'buyer', 'prospect', 'lead', 'user', 'visitor', 'enquirer', 'inquirer', 'investor']);
const CALLER_NAMES = new Set(['caller', 'agent', 'executive', 'sales executive', 'sales', 'salesperson', 'sales person', 'salesman', 'sales rep', 'rep', 'sales manager', 'manager', 'rm', 'relationship manager', 'trainer', 'advisor', 'consultant', 'you', 'me', 'speaker']);
const NOT_A_SPEAKER = new Set(['note', 'tip', 'example', 'remember', 'important', 'step', 'point', 'summary', 'question', 'answer', 'objection', 'response', 'reply', 'hint', 'scenario', 'situation', 'goal', 'do', "don't", 'dont']);
const LABEL = /^[\s*_#>\-•\[(]*([A-Za-z][A-Za-z.' ]{0,24}?)(?:\s*\([^)]{0,30}\))?[\s*_\])]*[:：]\s*(.*)$/;

function labelOf(line: string): { name: string; text: string } | null {
  const m = line.match(LABEL);
  if (!m) return null;
  const name = m[1].trim().toLowerCase().replace(/\.$/, '');
  if (!name || name.split(/\s+/).length > 3 || NOT_A_SPEAKER.has(name)) return null;
  return { name, text: m[2].replace(/^[*_\s]+/, '') };
}

/** The script with every speaker name changed to "Caller:" or "Client:" (lines without a name stay as they are). */
export function normalizeSpeakers(script: string): string {
  const lines = script.split('\n');
  const found = lines.map((l) => labelOf(l.trim()));
  const names = [...new Set(found.filter((f): f is { name: string; text: string } => !!f).map((f) => f.name))];
  const role = new Map<string, 'Caller' | 'Client'>();
  names.forEach((n) => { if (CLIENT_NAMES.has(n)) role.set(n, 'Client'); else if (CALLER_NAMES.has(n)) role.set(n, 'Caller'); });
  // two made-up names (e.g. "Rahul:" and "Priya:") are the two people of the call: the first to speak is the caller
  const unknown = names.filter((n) => !role.has(n));
  if (unknown.length === 2 && names.length === 2) { role.set(unknown[0], 'Caller'); role.set(unknown[1], 'Client'); }
  else if (unknown.length === 1 && names.length === 2) role.set(unknown[0], [...role.values()][0] === 'Client' ? 'Caller' : 'Client');
  return lines.map((l, i) => {
    const f = found[i];
    const r = f ? role.get(f.name) : undefined;
    return f && r ? `${r}: ${f.text}` : l;
  }).join('\n');
}
