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
const NOT_A_SPEAKER = new Set(['scene', 'setting', 'title', 'topic', 'context', 'location', 'characters', 'background', 'objective', 'takeaway', 'key learning', 'key learnings', 'tips', 'outcome', 'note', 'tip', 'example', 'remember', 'important', 'step', 'point', 'summary', 'question', 'answer', 'objection', 'response', 'reply', 'hint', 'scenario', 'situation', 'goal', 'do', "don't", 'dont']);
const LABEL = /^[\s*_>\-•\[(]*([A-Za-z][A-Za-z.'’ ]{0,24}?)(?:\s*\(([^)]{0,30})\))?[\s*_\])]*[:：]\s*(.*)$/;

const isRoleName = (n: string) => CLIENT_NAMES.has(n) || CALLER_NAMES.has(n) || FAMILY_NAMES.has(n);

function labelOf(line: string): { name: string; as: string; text: string } | null {
  const m = line.match(LABEL);
  if (!m) return null;
  let as = m[1].trim().replace(/\.$/, '');
  // "Rahul (Husband):" - the bracket says who it is
  const hint = m[2]?.trim() ?? '';
  if (isRoleName(hint.toLowerCase()) && !isRoleName(as.toLowerCase())) as = hint;
  const name = as.toLowerCase().replace(/’/g, "'");
  if (!name || name.split(/\s+/).length > 3 || NOT_A_SPEAKER.has(name)) return null;
  return { name, as, text: m[3].replace(/^[*_\s]+/, '') };
}

export type Role = 'Caller' | 'Client' | 'Family';

/** "Husband" / "Wife" ... say whether a man or a woman is speaking; other names do not. */
export function genderOfName(name: string): 'Man' | 'Woman' | '' {
  const n = name.toLowerCase().replace(/’/g, "'");
  if (/\b(husband|father|dad|son|brother|sir)$|^mr\b/.test(n)) return 'Man';
  if (/\b(wife|mother|mom|daughter|sister|madam|ma'am)$|^(mrs|ms)\b/.test(n)) return 'Woman';
  return '';
}

/** Which name in the script speaks as which person. */
function rolesOf(found: ({ name: string } | null)[]): Map<string, Role> {
  const names = [...new Set(found.filter((f): f is { name: string } => !!f).map((f) => f.name))];
  const role = new Map<string, Role>();
  // "Wife:" is a third person when the client is there too; alone with the caller, the wife is the client
  const aThird = names.some((n) => CLIENT_NAMES.has(n)) || names.length >= 3;
  const athome = (n: string) => FAMILY_NAMES.has(n) || /\s(wife|husband)$/.test(n) || /^(mrs|ms)\b|^(madam|ma'am)$/.test(n);
  names.forEach((n) => {
    if (n === 'family' || n === 'family member' || (aThird && athome(n))) role.set(n, 'Family');
    else if (CLIENT_NAMES.has(n) || /^mr\b|^sir$/.test(n)) role.set(n, 'Client');
    else if (CALLER_NAMES.has(n)) role.set(n, 'Caller');
  });
  // two made-up names (e.g. "Rahul:" and "Priya:") are the two people of the call: the first to speak is the caller
  const main = names.filter((n) => role.get(n) !== 'Family');
  const unknown = main.filter((n) => !role.has(n));
  if (unknown.length === 2 && main.length === 2) { role.set(unknown[0], 'Caller'); role.set(unknown[1], 'Client'); }
  else if (unknown.length === 1 && main.length === 2) role.set(unknown[0], role.get(main.find((n) => n !== unknown[0])!) === 'Client' ? 'Caller' : 'Client');
  // three made-up names: caller, client, and someone at home, in the order they speak
  else if (unknown.length === 3 && names.length === 3) { role.set(unknown[0], 'Caller'); role.set(unknown[1], 'Client'); role.set(unknown[2], 'Family'); }
  // a husband and wife with no "Client:" line: one of them is the client (else both would share one voice)
  const family = names.filter((n) => role.get(n) === 'Family');
  if (family.length && ![...role.values()].includes('Client')) role.set(family.find((n) => /\bhusband$/.test(n)) ?? family[0], 'Client');
  return role;
}

export interface ReadScript {
  /** what is spoken: only "Caller:", "Client:", "Family:" lines */
  spoken: string;
  /** the same lines with the names as written, for the page */
  shown: string;
  /** headings, notes and tips that are left out of the sound */
  skipped: string[];
  /** the names the script uses, e.g. { Caller: ['Salesperson'], Client: ['Husband'], Family: ['Wife'] } */
  people: Partial<Record<Role, string[]>>;
}

// marks and stage directions from a copied chat answer: never read out
const unmarked = (line: string) => line.replace(/\*+|`|__/g, '').replace(/^\s*[>•-]\s+/, '').trim();
const said = (text: string) => text
  .replace(/[([](?:smil|paus|laugh|nod|think|chuckl|interrupt|look|turn|whisper|sigh|surpris|hesitat)[^)\]]*[)\]]/gi, '')
  .replace(/^\s*(?:\([^)]*\)|\[[^\]]*\])\s*/, '')
  .replace(/\s{2,}/g, ' ')
  .trim();
const HEADING = /^#|^[-_=*]{3,}$|^\*\*[^*]+\*\*$|^[*_]*[([].*[)\]][*_]*$/;

/** A script as typed or pasted (from ChatGPT or anywhere), sorted into what is spoken and what is not. */
export function readScript(script: string): ReadScript {
  const raw = script.split('\n').map((l) => l.trim());
  const found = raw.map((l) => (l.startsWith('#') ? null : labelOf(unmarked(l))));
  const role = rolesOf(found);
  // no names at all: a plain text, spoken as it is
  if (!found.some((f) => f && role.has(f.name))) return { spoken: script, shown: script, skipped: [], people: {} };

  const turns: { who: Role; as: string; text: string }[] = [];
  const skipped: string[] = [];
  const people: ReadScript['people'] = {};
  let open = false; // may the next unnamed line belong to the last speaker?
  raw.forEach((line, i) => {
    const text = unmarked(line);
    const f = found[i];
    const who = f ? role.get(f.name) : undefined;
    const last = turns[turns.length - 1];
    if (f && who) {
      const names = (people[who] ??= []);
      const as = f.as[0].toUpperCase() + f.as.slice(1);
      if (!names.some((n) => n.toLowerCase() === f.name)) names.push(as);
      turns.push({ who, as, text: said(f.text) });
      open = true;
    } else if (!text) {
      if (last?.text) open = false; // a blank line ends a turn, unless the words are still to come
    } else if (HEADING.test(line)) {
      if (!/^[-_=*]+$/.test(line)) skipped.push(text.replace(/^#+\s*/, ''));
      open = false;
    } else if (open && last) {
      last.text = `${last.text} ${said(text)}`.trim();
    } else {
      skipped.push(text);
    }
  });
  const lines = turns.filter((t) => t.text);
  return {
    spoken: lines.map((t) => `${t.who}: ${t.text}`).join('\n'),
    shown: lines.map((t) => `${t.as}: ${t.text}`).join('\n'),
    skipped,
    people,
  };
}

/** The script with every speaker name changed to "Caller:", "Client:" or "Family:" (lines without a name stay as they are). */
export function normalizeSpeakers(script: string): string {
  const lines = script.split('\n');
  const found = lines.map((l) => labelOf(l.trim()));
  const role = rolesOf(found);
  return lines.map((l, i) => {
    const f = found[i];
    const r = f ? role.get(f.name) : undefined;
    return f && r ? `${r}: ${f.text}` : l;
  }).join('\n');
}
