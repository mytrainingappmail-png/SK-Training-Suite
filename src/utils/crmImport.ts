// Turning an uploaded sheet into leads: which column is which, what will be rejected, and the files we hand back.

import type { ImportFailedRow, LeadFields } from '../types/crm';

export type LeadKey = keyof LeadFields;

/** Order of the sample file and of the mapping screen. The other words are headings people commonly use. */
export const LEAD_COLUMNS: { key: LeadKey; label: string; also: string[] }[] = [
  { key: 'name', label: 'Customer Name', also: ['name', 'client name', 'full name', 'lead name'] },
  { key: 'mobile', label: 'Mobile Number', also: ['mobile', 'phone', 'phone number', 'contact', 'contact number', 'mobile no', 'whatsapp number'] },
  { key: 'alt_mobile', label: 'Alternate Mobile', also: ['alternate number', 'alternate mobile number', 'phone 2', 'secondary mobile'] },
  { key: 'email', label: 'Email', also: ['email id', 'email address', 'e mail'] },
  { key: 'city', label: 'City', also: [] },
  { key: 'location', label: 'Location', also: ['area', 'locality'] },
  { key: 'source', label: 'Lead Source', also: ['source'] },
  { key: 'campaign', label: 'Campaign Name', also: ['campaign'] },
  { key: 'project', label: 'Project Interested In', also: ['project', 'project name'] },
  { key: 'property_type', label: 'Property Type', also: [] },
  { key: 'configuration', label: 'Configuration', also: ['property configuration', 'bhk'] },
  { key: 'budget_min', label: 'Budget From', also: ['budget', 'min budget', 'budget min'] },
  { key: 'budget_max', label: 'Budget To', also: ['max budget', 'budget max'] },
  { key: 'preferred_location', label: 'Preferred Location', also: [] },
  { key: 'timeline', label: 'Purchase Timeline', also: ['timeline'] },
  { key: 'buyer_type', label: 'End User / Investor', also: ['buyer type', 'customer type'] },
  { key: 'category', label: 'Residential / Commercial', also: ['category', 'requirement type'] },
  { key: 'possession', label: 'Ready / Under Construction', also: ['possession', 'possession status'] },
  { key: 'funding', label: 'Self-Funding / Loan', also: ['funding', 'loan'] },
  { key: 'decision_maker', label: 'Decision Maker', also: [] },
  { key: 'remarks', label: 'Remarks', also: ['customer remarks', 'comments', 'notes'] },
];

const plain = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** For each lead field, the number of the sheet column that fills it (-1 = none). A column is used once. */
export function guessMapping(headings: unknown[]): Record<LeadKey, number> {
  const taken = new Set<number>();
  const heads = headings.map(plain);
  const map = {} as Record<LeadKey, number>;
  // exact headings first, so "Budget" never steals the column meant for "Budget From"
  for (const pass of [(c: (typeof LEAD_COLUMNS)[number]) => [plain(c.label)], (c: (typeof LEAD_COLUMNS)[number]) => c.also.map(plain)]) {
    for (const col of LEAD_COLUMNS) {
      if (map[col.key] !== undefined && map[col.key] >= 0) continue;
      const at = heads.findIndex((h, i) => !taken.has(i) && h !== '' && pass(col).includes(h));
      map[col.key] = at;
      if (at >= 0) taken.add(at);
    }
  }
  return map;
}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
};

/** Rows below the heading, as lead fields. Rows with nothing in them at all are left out. */
export function buildRows(sheet: unknown[][], mapping: Record<LeadKey, number>): Partial<LeadFields>[] {
  return sheet.slice(1)
    .filter((cells) => cells.some((c) => cellText(c) !== ''))
    .map((cells) => {
      const row: Partial<LeadFields> = {};
      for (const { key } of LEAD_COLUMNS) {
        const value = mapping[key] >= 0 ? cellText(cells[mapping[key]]) : '';
        if (value) row[key] = value;
      }
      return row;
    });
}

/** The same rule the database uses: 7-15 digits, compared by the last 10. */
export function mobileKey(value: string | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 ? digits.slice(-10) : null;
}

export function previewProblems(rows: Partial<LeadFields>[]): { missingName: number; badMobile: number; repeated: number } {
  const seen = new Set<string>();
  let missingName = 0, badMobile = 0, repeated = 0;
  for (const row of rows) {
    const key = mobileKey(row.mobile);
    if (!row.name) missingName++;
    else if (!key) badMobile++;
    else if (seen.has(key)) repeated++;
    else seen.add(key);
  }
  return { missingName, badMobile, repeated };
}

// A cell starting with = + - @ would be run as a formula when the file is opened in Excel.
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) && !/^\+?\d[\d\s-]*$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

export function templateCsv(): string {
  return csv([LEAD_COLUMNS.map((c) => c.label)]);
}

export function failedRowsCsv(rows: ImportFailedRow[]): string {
  return csv([
    ['Row in file', 'Problem', ...LEAD_COLUMNS.map((c) => c.label)],
    ...rows.map((r) => [r.row_no, r.reason, ...LEAD_COLUMNS.map((c) => r.data[c.key] ?? '')]),
  ]);
}
