// A long script is spoken in parts (the voice service takes about 4000 letters at a time) and the parts are joined into one
// sound, so the owner never has to split a long call or lesson by hand.

export const MAX_SCRIPT_CHARS = 12000;
const PART = 3500;
/** Letters sent in one Hinglish rewrite: small enough for the AI to answer well inside its time limit. */
export const HINGLISH_BATCH = 1500;

/** The script cut into pieces of at most `max` letters with at most two people in each (the voice service makes two voices at a
 * time, so a call with a third person is made in more pieces). A cut falls between lines (turns of the call); a single very long
 * line is cut after a full stop, and the speaker's name is kept on each piece. */
export function splitForSpeech(script: string, max = PART): string[] {
  const parts: string[] = [];
  let current = '';
  const people = new Set<string>();
  const push = (line: string) => {
    const who = line.match(/^(caller|client|family)\s*:/i)?.[1].toLowerCase();
    const third = !!who && people.size === 2 && !people.has(who);
    if (current && (third || current.length + line.length + 1 > max)) { parts.push(current); current = ''; people.clear(); }
    current += (current ? '\n' : '') + line;
    if (who) people.add(who);
  };
  for (const raw of script.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (raw.length <= max) { push(raw); continue; }
    const who = raw.match(/^(caller|client|family)\s*:\s*/i)?.[0] ?? '';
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
// The voice maker only knows "Caller:", "Client:" and "Family:" (someone at home with the client). A script typed with other
// names ("Customer:", "Sales Executive:", "Wife:" ...) would have the name read out loud, so the names are changed first.
const CLIENT_NAMES = new Set(['client', 'customer', 'buyer', 'prospect', 'lead', 'user', 'visitor', 'enquirer', 'inquirer', 'investor']);
const CALLER_NAMES = new Set(['caller', 'agent', 'executive', 'sales executive', 'sales', 'salesperson', 'sales person', 'salesman', 'sales rep', 'rep', 'sales manager', 'manager', 'rm', 'relationship manager', 'trainer', 'advisor', 'consultant', 'you', 'me', 'speaker']);
const FAMILY_NAMES = new Set(['wife', 'husband', 'spouse', 'mother', 'father', 'mom', 'dad', 'son', 'daughter', 'brother', 'sister', 'friend']);
const NOT_A_SPEAKER = new Set(['note', 'tip', 'example', 'remember', 'important', 'step', 'point', 'summary', 'question', 'answer', 'objection', 'response', 'reply', 'hint', 'scenario', 'situation', 'goal', 'do', "don't", 'dont']);
const LABEL = /^[\s*_#>\-•\[(]*([A-Za-z][A-Za-z.' ]{0,24}?)(?:\s*\([^)]{0,30}\))?[\s*_\])]*[:：]\s*(.*)$/;

function labelOf(line: string): { name: string; text: string } | null {
  const m = line.match(LABEL);
  if (!m) return null;
  const name = m[1].trim().toLowerCase().replace(/\.$/, '');
  if (!name || name.split(/\s+/).length > 3 || NOT_A_SPEAKER.has(name)) return null;
  return { name, text: m[2].replace(/^[*_\s]+/, '') };
}

/** The script with every speaker name changed to "Caller:", "Client:" or "Family:" (lines without a name stay as they are). */
export function normalizeSpeakers(script: string): string {
  const lines = script.split('\n');
  const found = lines.map((l) => labelOf(l.trim()));
  const names = [...new Set(found.filter((f): f is { name: string; text: string } => !!f).map((f) => f.name))];
  const role = new Map<string, 'Caller' | 'Client' | 'Family'>();
  // "Wife:" is a third person when the client is there too; alone with the caller, the wife is the client
  const aThird = names.some((n) => CLIENT_NAMES.has(n)) || names.length >= 3;
  names.forEach((n) => {
    if (n === 'family' || n === 'family member' || (aThird && (FAMILY_NAMES.has(n) || /\s(wife|husband)$/.test(n)))) role.set(n, 'Family');
    else if (CLIENT_NAMES.has(n)) role.set(n, 'Client');
    else if (CALLER_NAMES.has(n)) role.set(n, 'Caller');
  });
  // two made-up names (e.g. "Rahul:" and "Priya:") are the two people of the call: the first to speak is the caller
  const main = names.filter((n) => role.get(n) !== 'Family');
  const unknown = main.filter((n) => !role.has(n));
  if (unknown.length === 2 && main.length === 2) { role.set(unknown[0], 'Caller'); role.set(unknown[1], 'Client'); }
  else if (unknown.length === 1 && main.length === 2) role.set(unknown[0], role.get(main.find((n) => n !== unknown[0])!) === 'Client' ? 'Caller' : 'Client');
  return lines.map((l, i) => {
    const f = found[i];
    const r = f ? role.get(f.name) : undefined;
    return f && r ? `${r}: ${f.text}` : l;
  }).join('\n');
}
