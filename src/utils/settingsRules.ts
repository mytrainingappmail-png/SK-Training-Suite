// Helpers for the owner's Company Controls screen: a readable name for a setting, and the allowed values read from the database's own CHECK rules.

const WORDS: Record<string, string> = { f2f: "Face-to-face", sv: "Site visit", conn: "Connected calls", pt: "PT", id: "ID", url: "link", per5: "per 5 min", cert: "certificate", min: "Minimum" };
export function labelOf(name: string): string {
  const words = name.split("_").map((w) => WORDS[w] ?? w);
  const s = words.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Reads the database's CHECK rules for one column: a fixed list of choices, or a minimum / maximum. */
export function rulesFor(column: string, checks: string[]): { options?: string[]; min?: number; max?: number } {
  const text = checks.filter((c) => new RegExp(`\\b${column}\\b`).test(c)).join(" ");
  const list = text.match(new RegExp(`${column}\\s*=\\s*ANY\\s*\\(ARRAY\\[(.*?)\\]\\)`));
  if (list) return { options: Array.from(list[1].matchAll(/'([^']*)'/g)).map((m) => m[1]) };
  const out: { min?: number; max?: number } = {};
  const ge = text.match(new RegExp(`${column}\\s*>=\\s*(-?\\d+)`));
  const gt = text.match(new RegExp(`${column}\\s*>\\s*(-?\\d+)`));
  const le = text.match(new RegExp(`${column}\\s*<=\\s*(-?\\d+)`));
  if (ge) out.min = Number(ge[1]); else if (gt) out.min = Number(gt[1]) + 1;
  if (le) out.max = Number(le[1]);
  return out;
}
