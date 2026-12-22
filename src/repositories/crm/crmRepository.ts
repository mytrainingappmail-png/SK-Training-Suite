// All reads are limited by the database's own rules; all changes go through database functions that check who is asking.

import { supabase } from '../../lib/supabase';
import type {
  CrmTemplate, IntakeLogRow, WebsiteForm, ActivityLogRow, Dashboard, ExportLogRow, OwnerCompanyRow, PersonOrg, CrmAccess, CrmActivity, CrmAlert, CrmAutomationRule, CrmDocument, CrmLostRequest, LostRequestFields, CrmHistory, CrmLead, CrmNote, CrmOption, CrmPerson, CrmSettings, CrmStage, CrmTask, ImportBatch, ImportFailedRow,
  ImportResult, LeadFields, LeadQuery, NoteKind, OptionKind, PipelineColumn, ScoreParts,
} from '../../types/crm';

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export const DEFAULT_WEIGHTS = { budget: 15, engagement: 15, buying: 15, response: 10, timeline: 15, meeting: 10, visit: 15, followup: 5 };

export async function getCrmAccess(): Promise<CrmAccess> {
  return check(await supabase.rpc('get_crm_access')) as CrmAccess;
}

export async function listPeople(): Promise<CrmPerson[]> {
  return (check(await supabase.rpc('list_crm_people')) ?? []) as CrmPerson[];
}

export async function listStages(): Promise<CrmStage[]> {
  return check(await supabase.from('crm_stages').select('id, name, colour, sort, outcome, active, code').order('sort').order('name')) as CrmStage[];
}

export async function listOptions(): Promise<CrmOption[]> {
  return check(await supabase.from('crm_options').select('id, kind, label, sort, active').order('sort').order('label')) as CrmOption[];
}

export async function getSettings(companyId: string): Promise<CrmSettings> {
  const row = check(await supabase.from('crm_settings').select('team_leader_can_reassign, country_code, require_visit_for_completed, score_weights, auto_assign_ids, export_role').eq('company_id', companyId).maybeSingle()) as CrmSettings | null;
  return row ?? { team_leader_can_reassign: false, country_code: '', require_visit_for_completed: true, score_weights: DEFAULT_WEIGHTS, auto_assign_ids: [], export_role: 'admin' };
}

/** Start of today and of tomorrow, on this device's clock. */
function todayRange(now = new Date()): [string, string] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return [start.toISOString(), end.toISOString()];
}

export async function listLeads(companyId: string, q: LeadQuery): Promise<{ rows: CrmLead[]; total: number }> {
  let query = supabase.from('crm_leads').select('*', { count: 'exact' }).eq('company_id', companyId);
  query = q.archived ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
  if (q.stageId) query = query.eq('stage_id', q.stageId);
  if (q.source) query = query.eq('source', q.source);
  if (q.owners === 'unassigned') query = query.is('owner_id', null);
  else if (q.owners) query = query.in('owner_id', q.owners);
  if (q.followUp === 'overdue') query = query.lt('next_follow_up_at', new Date().toISOString());
  if (q.followUp === 'today') {
    const [from, to] = todayRange();
    query = query.gte('next_follow_up_at', from).lt('next_follow_up_at', to);
  }
  if (q.followUp === 'none') query = query.is('next_follow_up_at', null);
  // characters that would break the search expression are dropped
  const text = q.search.replace(/[,()%*\\"]/g, ' ').trim();
  if (text) {
    const digits = text.replace(/\D/g, '');
    const parts = [`name.ilike.%${text}%`, `lead_no.ilike.%${text}%`, `city.ilike.%${text}%`, `project.ilike.%${text}%`];
    if (digits.length >= 3) parts.push(`mobile_key.ilike.%${digits.slice(-10)}%`);
    query = query.or(parts.join(','));
  }
  const from = q.page * q.pageSize;
  const res = await query
    .order(q.sort, { ascending: q.sort !== 'created_at' && q.sort !== 'score', nullsFirst: false })
    .order('lead_no', { ascending: false })
    .range(from, from + q.pageSize - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: (res.data ?? []) as CrmLead[], total: res.count ?? 0 };
}

export async function getLead(id: string): Promise<CrmLead | null> {
  return check(await supabase.from('crm_leads').select('*').eq('id', id).maybeSingle()) as CrmLead | null;
}

export async function getStageCounts(owners: string[] | null): Promise<Record<string, number>> {
  const rows = (check(await supabase.rpc('get_crm_stage_counts', { p_owners: owners })) ?? []) as { stage_id: string; leads: number }[];
  return Object.fromEntries(rows.map((r) => [r.stage_id, Number(r.leads)]));
}

export async function getScoreParts(leadId: string): Promise<ScoreParts> {
  return check(await supabase.rpc('crm_score_parts', { p_lead: leadId })) as ScoreParts;
}

export async function listHistory(leadId: string): Promise<CrmHistory[]> {
  return check(await supabase.from('crm_lead_history').select('*').eq('lead_id', leadId).order('at', { ascending: false }).order('id', { ascending: false })) as CrmHistory[];
}

export async function listNotes(leadId: string): Promise<CrmNote[]> {
  return check(await supabase.from('crm_notes').select('*').eq('lead_id', leadId).order('created_at', { ascending: false })) as CrmNote[];
}

export async function saveLead(id: string | null, fields: Partial<LeadFields>): Promise<string> {
  // a new lead goes through crm_add_lead, which also hands it out if the company set auto-assign
  const res = id ? await supabase.rpc('crm_save_lead', { p_id: id, p: fields }) : await supabase.rpc('crm_add_lead', { p: fields });
  return (check(res) as string | null) ?? id ?? '';
}

export async function assignLeads(leadIds: string[], employeeIds: string[]): Promise<number> {
  return check(await supabase.rpc('crm_assign_leads', { p_leads: leadIds, p_employees: employeeIds })) as number;
}

export async function setStage(leadId: string, stageId: string, note: string): Promise<void> {
  check(await supabase.rpc('crm_set_stage', { p_lead: leadId, p_stage: stageId, p_note: note || null }));
}

export async function addNote(leadId: string, kind: NoteKind, body: string): Promise<void> {
  check(await supabase.rpc('crm_add_note', { p_lead: leadId, p_kind: kind, p_body: body }));
}

export async function setFollowUp(leadId: string, at: string | null, note: string): Promise<void> {
  check(await supabase.rpc('crm_set_follow_up', { p_lead: leadId, p_at: at, p_note: note || null }));
}

export async function archiveLead(leadId: string, archive: boolean, reason: string): Promise<void> {
  check(await supabase.rpc('crm_archive_lead', { p_lead: leadId, p_archive: archive, p_reason: reason || null }));
}

export async function saveMember(employeeId: string, role: 'admin' | 'member', active: boolean): Promise<void> {
  check(await supabase.rpc('crm_save_member', { p_employee: employeeId, p_role: role, p_active: active }));
}

export async function saveSettings(s: CrmSettings): Promise<void> {
  check(await supabase.rpc('crm_save_settings', { p_team_leader_can_reassign: s.team_leader_can_reassign, p_country_code: s.country_code }));
}

export async function saveStage(stage: Omit<CrmStage, 'id' | 'outcome' | 'code'> & { id: string | null }): Promise<void> {
  check(await supabase.rpc('crm_save_stage', { p_id: stage.id, p_name: stage.name, p_colour: stage.colour, p_sort: stage.sort, p_active: stage.active }));
}

export async function saveOption(option: { id: string | null; kind: OptionKind; label: string; sort: number; active: boolean }): Promise<void> {
  check(await supabase.rpc('crm_save_option', { p_id: option.id, p_kind: option.kind, p_label: option.label, p_sort: option.sort, p_active: option.active }));
}

export async function importLeadsPart(fileName: string, rows: Partial<LeadFields>[], employeeIds: string[], batchId: string | null): Promise<ImportResult> {
  return check(await supabase.rpc('crm_import_leads', { p_file_name: fileName, p_rows: rows, p_employees: employeeIds, p_batch: batchId })) as ImportResult;
}

export async function listImportBatches(): Promise<ImportBatch[]> {
  return check(await supabase.from('crm_import_batches').select('*').order('uploaded_at', { ascending: false }).limit(50)) as ImportBatch[];
}

export async function listFailedRows(batchId: string): Promise<ImportFailedRow[]> {
  const all: ImportFailedRow[] = [];
  for (let from = 0; ; from += 1000) {
    const page = check(await supabase.from('crm_import_rows').select('row_no, status, reason, data').eq('batch_id', batchId).order('row_no').range(from, from + 999)) as ImportFailedRow[];
    all.push(...page);
    if (page.length < 1000) return all;
  }
}

export async function listActivities(leadId: string): Promise<CrmActivity[]> {
  return check(await supabase.from('crm_activities').select('*').eq('lead_id', leadId).order('happened_at', { ascending: false })) as CrmActivity[];
}

export async function logActivity(leadId: string, fields: Record<string, string>): Promise<void> {
  check(await supabase.rpc('crm_log_activity', { p_lead: leadId, p: fields }));
}

export interface TaskQuery {
  leadId?: string;
  /** whose tasks; null = everyone's the person may see */
  assignees: string[] | null;
  show: 'open' | 'overdue' | 'today' | 'upcoming' | 'closed' | 'all';
  meetingsOnly?: boolean;
  page: number;
  pageSize: number;
}

export async function listTasks(companyId: string, q: TaskQuery): Promise<{ rows: CrmTask[]; total: number }> {
  let query = supabase.from('crm_tasks').select('*, lead:crm_leads(name, lead_no, mobile)', { count: 'exact' }).eq('company_id', companyId);
  if (q.leadId) query = query.eq('lead_id', q.leadId);
  if (q.assignees) query = query.in('assignee_id', q.assignees);
  if (q.meetingsOnly) query = query.in('type', ['f2f', 'vc', 'site_visit', 'revisit']);
  if (q.show === 'closed') query = query.in('status', ['completed', 'cancelled']);
  else if (q.show !== 'all') query = query.in('status', ['pending', 'in_progress']);
  const [from, to] = todayRange();
  if (q.show === 'overdue') query = query.lt('due_at', new Date().toISOString());
  if (q.show === 'today') query = query.gte('due_at', from).lt('due_at', to);
  if (q.show === 'upcoming') query = query.gte('due_at', to);
  const start = q.page * q.pageSize;
  const res = await query.order('due_at', { ascending: q.show !== 'closed' && q.show !== 'all' }).range(start, start + q.pageSize - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: (res.data ?? []) as CrmTask[], total: res.count ?? 0 };
}

export async function saveTask(id: string | null, leadId: string, fields: Record<string, string>): Promise<void> {
  check(await supabase.rpc('crm_save_task', { p_id: id, p_lead: leadId, p: fields }));
}

export async function closeTask(id: string, status: 'in_progress' | 'completed' | 'cancelled', outcome: string): Promise<void> {
  check(await supabase.rpc('crm_close_task', { p_id: id, p_status: status, p_outcome: outcome || null }));
}

export async function getPipeline(owners: string[] | null, find: Pick<LeadQuery, 'search' | 'source' | 'followUp'>): Promise<Record<string, PipelineColumn>> {
  const [from, to] = todayRange();
  const rows = (check(await supabase.rpc('get_crm_pipeline', {
    p_owners: owners, p_search: find.search, p_source: find.source, p_follow_up: find.followUp, p_from: from, p_to: to,
  })) ?? []) as PipelineColumn[];
  return Object.fromEntries(rows.map((r) => [r.stage_id, { stage_id: r.stage_id, leads: Number(r.leads), value: Number(r.value), overdue: Number(r.overdue) }]));
}

export async function listAlerts(): Promise<CrmAlert[]> {
  return check(await supabase.from('crm_notifications').select('id, lead_id, kind, title, body, created_at, read_at').order('created_at', { ascending: false }).limit(100)) as CrmAlert[];
}

export async function markAlertsRead(id: number | null): Promise<void> {
  check(await supabase.rpc('crm_mark_alerts_read', { p_id: id }));
}

export async function saveVisitRule(require: boolean): Promise<void> {
  check(await supabase.rpc('crm_save_visit_rule', { p_require: require }));
}

export async function requestLost(leadId: string, fields: LostRequestFields): Promise<void> {
  check(await supabase.rpc('crm_request_lost', { p_lead: leadId, p: fields }));
}

export async function decideLost(requestId: string, approve: boolean, remarks: string): Promise<void> {
  check(await supabase.rpc('crm_decide_lost', { p_request: requestId, p_approve: approve, p_remarks: remarks }));
}

export async function listLostRequests(companyId: string, filter: { leadId?: string; pendingOnly?: boolean } = {}): Promise<CrmLostRequest[]> {
  let query = supabase.from('crm_lost_requests').select('*, lead:crm_leads(name, lead_no, owner_id)').eq('company_id', companyId);
  if (filter.leadId) query = query.eq('lead_id', filter.leadId);
  if (filter.pendingOnly) query = query.eq('status', 'pending');
  return check(await query.order('requested_at', { ascending: false }).limit(200)) as CrmLostRequest[];
}

export async function editNote(noteId: string, body: string): Promise<void> {
  check(await supabase.rpc('crm_edit_note', { p_note: noteId, p_body: body }));
}

export async function listDocuments(leadId: string): Promise<CrmDocument[]> {
  return check(await supabase.from('crm_documents').select('id, name, path, size_bytes, uploaded_by, uploaded_at').eq('lead_id', leadId).order('uploaded_at', { ascending: false })) as CrmDocument[];
}

export async function uploadDocument(companyId: string, leadId: string, file: File): Promise<void> {
  const path = `${companyId}/${leadId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
  const up = await supabase.storage.from('crm-documents').upload(path, file);
  if (up.error) throw new Error(up.error.message);
  check(await supabase.rpc('crm_add_document', { p_lead: leadId, p_name: file.name, p_path: path, p_size: file.size }));
}

/** A link to the private file that works for one minute. */
export async function documentLink(path: string, name: string): Promise<string> {
  const res = await supabase.storage.from('crm-documents').createSignedUrl(path, 60, { download: name });
  if (res.error) throw new Error(res.error.message);
  return res.data.signedUrl;
}

export async function listAutomation(companyId: string): Promise<CrmAutomationRule[]> {
  return check(await supabase.from('crm_automation_rules').select('code, active, hours').eq('company_id', companyId)) as CrmAutomationRule[];
}

export async function saveAutomation(code: string, active: boolean, hours: number | null): Promise<void> {
  check(await supabase.rpc('crm_save_automation', { p_code: code, p_active: active, p_hours: hours }));
}

export async function saveScoring(weights: CrmSettings['score_weights'], autoAssign: string[]): Promise<void> {
  check(await supabase.rpc('crm_save_scoring', { p_weights: weights, p_auto_assign: autoAssign }));
}

export async function getDashboard(filters: Record<string, unknown>): Promise<Dashboard> {
  return check(await supabase.rpc('get_crm_dashboard', { p: filters })) as Dashboard;
}

export async function listReportLeads(filters: Record<string, unknown>, from: number, to: number): Promise<{ rows: CrmLead[]; total: number }> {
  const res = await supabase.rpc('crm_filter_leads', { p: filters }, { count: 'exact' }).order('created_at', { ascending: false }).order('lead_no', { ascending: false }).range(from, to);
  if (res.error) throw new Error(res.error.message);
  return { rows: (res.data ?? []) as CrmLead[], total: res.count ?? 0 };
}

export async function listPeopleOrg(): Promise<PersonOrg[]> {
  return (check(await supabase.rpc('crm_people_org')) ?? []) as PersonOrg[];
}

export async function logExport(format: string, rows: number, filters: Record<string, unknown>): Promise<void> {
  check(await supabase.rpc('crm_log_export', { p_format: format, p_rows: rows, p_filters: filters }));
}

export async function saveExportRole(role: CrmSettings['export_role']): Promise<void> {
  check(await supabase.rpc('crm_save_export_role', { p_role: role }));
}

export async function listActivityLog(companyId: string, by: string, page: number, pageSize: number): Promise<{ rows: ActivityLogRow[]; total: number }> {
  let query = supabase.from('crm_lead_history').select('*, lead:crm_leads(name, lead_no)', { count: 'exact' }).eq('company_id', companyId);
  if (by) query = query.eq('by_id', by);
  const res = await query.order('at', { ascending: false }).order('id', { ascending: false }).range(page * pageSize, (page + 1) * pageSize - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: (res.data ?? []) as ActivityLogRow[], total: res.count ?? 0 };
}

export async function listExportLog(companyId: string): Promise<ExportLogRow[]> {
  return check(await supabase.from('crm_export_log').select('id, by_id, at, format, row_count').eq('company_id', companyId).order('at', { ascending: false }).limit(50)) as ExportLogRow[];
}

export async function isPlatformCompany(companyId: string): Promise<boolean> {
  const row = check(await supabase.from('companies').select('is_platform_operator').eq('id', companyId).maybeSingle()) as { is_platform_operator: boolean } | null;
  return !!row?.is_platform_operator;
}

export async function getOwnerOverview(): Promise<OwnerCompanyRow[]> {
  return (check(await supabase.rpc('get_crm_owner_overview')) ?? []) as OwnerCompanyRow[];
}

export async function listTemplates(): Promise<CrmTemplate[]> {
  return (check(await supabase.rpc('crm_list_templates')) ?? []) as CrmTemplate[];
}

export async function saveTemplate(id: string | null, fields: Record<string, string>): Promise<void> {
  check(await supabase.rpc('crm_save_template', { p_id: id, p: fields }));
}

export async function getCompanyName(companyId: string): Promise<string> {
  const row = check(await supabase.from('companies').select('company_name').eq('id', companyId).maybeSingle()) as { company_name: string } | null;
  return row?.company_name ?? '';
}

export async function getWebsiteForm(companyId: string): Promise<WebsiteForm | null> {
  return check(await supabase.from('crm_web_intake').select('enabled, created_at, last_received_at').eq('company_id', companyId).maybeSingle()) as WebsiteForm | null;
}

export async function listIntakeLog(companyId: string): Promise<IntakeLogRow[]> {
  return check(await supabase.from('crm_intake_log').select('id, at, ok, message').eq('company_id', companyId).order('at', { ascending: false }).limit(30)) as IntakeLogRow[];
}

/** Returns the new key. It is shown once; only its fingerprint is kept. */
export async function newWebsiteKey(): Promise<string> {
  return check(await supabase.rpc('crm_new_website_key')) as string;
}

export async function setWebsiteForm(enabled: boolean): Promise<void> {
  check(await supabase.rpc('crm_set_website_form', { p_enabled: enabled }));
}

export async function testWebsiteKey(key: string): Promise<boolean> {
  const answer = check(await supabase.rpc('crm_intake', { p_key: key, p: {}, p_test: true })) as { ok: boolean; error?: string };
  if (!answer.ok) throw new Error(answer.error ?? 'Test failed');
  return true;
}

/** The public address and key of the database, needed inside a website form (both are already public in the app). */
export const publicApi = () => ({ url: String(import.meta.env.VITE_SUPABASE_URL), key: String(import.meta.env.VITE_SUPABASE_ANON_KEY) });
