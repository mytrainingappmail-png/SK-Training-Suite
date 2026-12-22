// Report filters and export files. The database applies the filters and only returns what the person may see.

import type { CrmLead, CrmPerson, CrmStage, PersonOrg, ReportFilters } from '../types/crm';

export const EMPTY_FILTERS: ReportFilters = {
  created_from: '', created_to: '', employee: '', team_leader: '', branch: '', department: '', designation: '', stage_id: '', outcome: '',
  source: '', project: '', campaign: '', location: '', budget_min: '', budget_max: '', follow_from: '', follow_to: '', activity_type: '',
  visit_status: '', meeting_status: '', age_min: '', age_max: '', intent: '', segment: '',
};

const INTENT: Record<string, [number, number]> = { high: [80, 100], medium: [60, 79], low: [40, 59], cold: [0, 39] };
const PEOPLE_KEYS = ['employee', 'team_leader', 'branch', 'department', 'designation', 'intent'];

/** What is sent to the database: empty boxes dropped, "whose" filters turned into a list of people. */
export function toPayload(f: ReportFilters, people: CrmPerson[], org: PersonOrg[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  Object.entries(f).forEach(([key, value]) => {
    if (value && !PEOPLE_KEYS.includes(key)) payload[key] = value;
  });
  if (f.intent && INTENT[f.intent]) {
    payload.score_min = String(INTENT[f.intent][0]);
    payload.score_max = String(INTENT[f.intent][1]);
  }
  if (f.employee || f.team_leader || f.branch || f.department || f.designation) {
    const orgOf = new Map(org.map((o) => [o.id, o]));
    payload.owners = people
      .filter((p) => (!f.employee || p.id === f.employee) && (!f.team_leader || p.manager_name === f.team_leader) && (!f.branch || p.branch_name === f.branch)
        && (!f.department || orgOf.get(p.id)?.department === f.department) && (!f.designation || orgOf.get(p.id)?.designation === f.designation))
      .map((p) => p.id);
  }
  return payload;
}

export const EXPORT_HEAD = ['Lead No', 'Customer', 'Mobile', 'Email', 'City', 'Project', 'Configuration', 'Budget From', 'Budget To', 'Source',
  'Campaign', 'Stage', 'Score', 'Assigned To', 'Team Leader', 'Branch', 'Next Follow-up', 'Created On'];

const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export function exportRows(leads: CrmLead[], stages: CrmStage[], people: CrmPerson[]): string[][] {
  const stage = new Map(stages.map((s) => [s.id, s.name]));
  const person = new Map(people.map((p) => [p.id, p]));
  return leads.map((l) => {
    const owner = l.owner_id ? person.get(l.owner_id) : undefined;
    return [l.lead_no, l.name, l.mobile, l.email, l.city, l.project, l.configuration, l.budget_min, l.budget_max, l.source, l.campaign,
      stage.get(l.stage_id), l.score, owner?.name, owner?.manager_name, owner?.branch_name, shortDate(l.next_follow_up_at), shortDate(l.created_at)]
      .map((v) => (v === null || v === undefined ? '' : String(v)));
  });
}

// a cell starting with = + - @ would be run as a formula by Excel; plain phone numbers are left alone
const safeCell = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^\+?[\d\s-]+$/.test(v) ? `'${v}` : v);

export const toCsv = (rows: string[][]) => rows.map((r) => r.map((v) => `"${safeCell(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A printable page; "Save as PDF" in the print box makes the PDF (works with any language). */
export function reportHtml(title: string, rows: string[][]): string {
  const cells = (r: string[], tag: string) => `<tr>${r.map((v) => `<${tag}>${escapeHtml(v)}</${tag}>`).join('')}</tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page{size:A4 landscape;margin:8mm} body{font:9px Arial,sans-serif;color:#111} h1{font-size:14px;margin:0 0 6px}
    table{width:100%;border-collapse:collapse} th,td{border:1px solid #bbb;padding:2px 4px;text-align:left;vertical-align:top;word-break:break-word}
    th{background:#1e3a5f;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact} thead{display:table-header-group}
  </style></head><body><h1>${escapeHtml(title)}</h1><table><thead>${cells(EXPORT_HEAD, 'th')}</thead><tbody>${rows.map((r) => cells(r, 'td')).join('')}</tbody></table></body></html>`;
}
