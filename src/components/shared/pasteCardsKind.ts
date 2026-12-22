// Which drawing a run of pasted cards is, judged from its words alone (the copy carries nothing else).

export type CardKind = 'bars' | 'funnel' | 'flow';

/** "100 Enquiries" -> 100, "1,200 Calls" -> 1200. A step number ("1. Quality Leads") is not an amount. */
function amount(title: string): number | null {
  const m = /^(\d[\d,]*(?:\.\d+)?)(?![\d,]|[.)])\s+\S/.exec(title);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

/** Bar lengths (0-100) when every card is a measured value, otherwise null. */
export function barPercents(titles: string[], details: string[]): number[] | null {
  if (!details.every((d) => d.includes('%'))) return null;
  const amounts = titles.map(amount);
  if (amounts.every((n) => n !== null)) {
    const max = Math.max(...(amounts as number[]));
    return max > 0 ? (amounts as number[]).map((n) => Math.round((n / max) * 100)) : null;
  }
  // no amounts in the titles: a detail that is just a percentage is the value itself
  const plain = details.map((d) => /^(\d{1,3}(?:\.\d+)?)\s*%$/.exec(d));
  return plain.every((m) => m !== null && Number(m[1]) <= 100) ? plain.map((m) => Math.round(Number((m as RegExpExecArray)[1]))) : null;
}

export function cardKind(titles: string[], details: string[]): CardKind {
  if (barPercents(titles, details)) return 'bars';
  // stage names written in capitals, three or more, with no step numbers: a funnel
  const capitals = titles.every((t) => !/^\d/.test(t) && t !== t.toLowerCase() && t === t.toUpperCase());
  return titles.length >= 3 && capitals ? 'funnel' : 'flow';
}
