// CSV for an FAQ: two columns, question and answer. Quoted cells may hold commas, quotes ("") and line breaks.

export interface FaqCsvItem { question: string; answer: string }

const HEADER = 'question,answer';

/** Splits CSV text into rows of cells, understanding "quoted, cells" with "" for a quote and line breaks inside quotes. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export function csvToFaqItems(text: string): FaqCsvItem[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];
  const data = rows[0][0]?.trim().toLowerCase() === 'question' ? rows.slice(1) : rows;
  return data.map((r) => ({ question: (r[0] ?? '').trim(), answer: (r[1] ?? '').trim() })).filter((f) => f.question !== '');
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function faqItemsToCsv(items: FaqCsvItem[]): string {
  return [HEADER, ...items.map((f) => `${q(f.question)},${q(f.answer)}`)].join('\n');
}

export function sampleFaqCsv(): string {
  return [
    HEADER,
    `${q('What is RERA?')},${q('Real Estate Regulatory Authority - the law governing real estate sales in India.')}`,
    `${q('What is carpet area?')},${q("The usable floor area inside a unit's walls, excluding common areas.")}`,
  ].join('\n');
}

export function downloadTextFile(content: string, filename: string, mime = 'text/csv') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
