// Lead CRM (premium add-on).

export type CrmRole = 'admin' | 'member';

export interface CrmAccess {
  role: CrmRole | null;
  employee_id: string;
  company_id: string;
  is_company_admin: boolean;
  has_team: boolean;
  unread: number;
}

export interface CrmPerson {
  id: string;
  name: string;
  code: string;
  crm_role: CrmRole | null;
  is_company_admin: boolean;
  manager_name: string | null;
  branch_name: string | null;
}

export type StageOutcome = 'open' | 'won' | 'lost' | 'dropped';

export interface CrmStage {
  id: string;
  name: string;
  colour: string;
  sort: number;
  outcome: StageOutcome;
  active: boolean;
  /** fixed meaning of a starting stage (null for stages the company added) */
  code: string | null;
}

export interface CrmSettings {
  team_leader_can_reassign: boolean;
  country_code: string;
  require_visit_for_completed: boolean;
  score_weights: Record<ScoreFactor, number>;
  auto_assign_ids: string[];
  export_role: 'admin' | 'team_leader' | 'everyone';
}

export type ScoreFactor = 'budget' | 'engagement' | 'buying' | 'response' | 'timeline' | 'meeting' | 'visit' | 'followup';

export type OptionKind = 'source' | 'property_type' | 'configuration' | 'timeline' | 'buyer_type' | 'category' | 'possession' | 'funding' | 'activity_outcome' | 'lost_reason';

export interface CrmOption {
  id: string;
  kind: OptionKind;
  label: string;
  sort: number;
  active: boolean;
}

/** The fields a person fills in; also the columns a file can be mapped to. */
export interface LeadFields {
  name: string;
  mobile: string;
  alt_mobile: string;
  email: string;
  city: string;
  location: string;
  source: string;
  campaign: string;
  project: string;
  property_type: string;
  configuration: string;
  budget_min: string;
  budget_max: string;
  preferred_location: string;
  timeline: string;
  buyer_type: string;
  category: string;
  possession: string;
  funding: string;
  decision_maker: string;
  remarks: string;
}

export interface CrmLead extends Omit<LeadFields, 'budget_min' | 'budget_max'> {
  id: string;
  lead_no: string;
  budget_min: number | null;
  budget_max: number | null;
  stage_id: string;
  stage_changed_at: string;
  owner_id: string | null;
  assigned_at: string | null;
  last_activity_at: string | null;
  next_follow_up_at: string | null;
  archived_at: string | null;
  created_at: string;
  score: number;
  lost_pending: boolean;
}

export interface CrmHistory {
  id: number;
  at: string;
  by_id: string | null;
  action: 'created' | 'assigned' | 'stage' | 'edited' | 'follow_up' | 'archived' | 'restored'
    | 'lost_requested' | 'lost_approved' | 'lost_rejected' | 'note_edited' | 'document' | 'enquiry';
  from_value: string | null;
  to_value: string | null;
  note: string | null;
}

export type NoteKind = 'general' | 'conversation' | 'meeting' | 'site_visit' | 'negotiation' | 'tl_remark' | 'admin_remark';

export interface CrmNote {
  id: string;
  author_id: string | null;
  kind: NoteKind;
  body: string;
  created_at: string;
}

export interface ImportBatch {
  id: string;
  file_name: string;
  uploaded_by: string | null;
  uploaded_at: string;
  total: number;
  added: number;
  duplicates: number;
  invalid: number;
  assigned: number;
}

export interface ImportFailedRow {
  row_no: number;
  status: 'duplicate' | 'invalid';
  reason: string;
  data: Partial<LeadFields>;
}

export interface ImportResult {
  batch_id: string;
  total: number;
  added: number;
  duplicates: number;
  invalid: number;
  assigned: number;
}

export interface LeadQuery {
  search: string;
  stageId: string;
  source: string;
  /** null = no filter; 'unassigned' = nobody; otherwise these people's leads */
  owners: string[] | 'unassigned' | null;
  followUp: '' | 'overdue' | 'today' | 'none';
  archived: boolean;
  sort: 'created_at' | 'name' | 'next_follow_up_at' | 'score';
  page: number;
  pageSize: number;
}

export type ActivityType =
  | 'outbound_call' | 'incoming_call' | 'whatsapp' | 'email' | 'f2f' | 'vc' | 'site_visit' | 'revisit'
  | 'follow_up' | 'negotiation' | 'feedback' | 'internal' | 'other';

export interface CrmActivity {
  id: string;
  lead_id: string;
  type: ActivityType;
  happened_at: string;
  by_id: string | null;
  outcome: string | null;
  customer_response: string | null;
  remarks: string | null;
  next_action: string | null;
  next_follow_up_at: string | null;
  duration_seconds: number | null;
  recording_url: string | null;
}

export type TaskType =
  | 'call_back' | 'follow_up' | 'f2f' | 'vc' | 'site_visit' | 'revisit' | 'send_documents' | 'send_brochure'
  | 'negotiation_follow_up' | 'booking_follow_up' | 'custom';

export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface CrmTask {
  id: string;
  lead_id: string;
  assignee_id: string | null;
  type: TaskType;
  title: string;
  description: string | null;
  due_at: string;
  priority: 'low' | 'normal' | 'high';
  status: TaskStatus;
  location: string | null;
  meeting_link: string | null;
  remind_minutes: number;
  outcome: string | null;
  completed_at: string | null;
  lead?: { name: string; lead_no: string; mobile: string } | null;
}

export interface CrmAlert {
  id: number;
  lead_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  created_at: string;
  read_at: string | null;
}

export interface PipelineColumn {
  stage_id: string;
  leads: number;
  value: number;
  overdue: number;
}

export interface LostRequestFields {
  reason: string;
  employee_remarks: string;
  customer_feedback: string;
  competitor: string;
  last_interaction_date: string;
  final_follow_up: string;
}

export interface CrmLostRequest extends Omit<LostRequestFields, 'competitor'> {
  id: string;
  lead_id: string;
  requested_by: string | null;
  requested_at: string;
  competitor: string | null;
  previous_stage: string;
  status: 'pending' | 'approved' | 'rejected';
  tl_remarks: string | null;
  decided_by: string | null;
  decided_at: string | null;
  final_stage: string | null;
  lead?: { name: string; lead_no: string; owner_id: string | null } | null;
}

export interface CrmDocument {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  uploaded_by: string | null;
  uploaded_at: string;
}

export interface CrmAutomationRule {
  code: string;
  active: boolean;
  hours: number | null;
}

/** Every box on the report screen; '' means "any". */
export type ReportFilters = Record<
  | 'created_from' | 'created_to' | 'employee' | 'team_leader' | 'branch' | 'department' | 'designation' | 'stage_id' | 'outcome' | 'source'
  | 'project' | 'campaign' | 'location' | 'budget_min' | 'budget_max' | 'follow_from' | 'follow_to' | 'activity_type' | 'visit_status'
  | 'meeting_status' | 'age_min' | 'age_max' | 'intent' | 'segment', string>;

export interface PersonOrg {
  id: string;
  department: string | null;
  designation: string | null;
}

export interface Dashboard {
  kpis: Record<
    'total' | 'new_today' | 'assigned' | 'contacted' | 'qualified' | 'meetings' | 'vc' | 'site_visits' | 'revisits' | 'negotiation' | 'won'
    | 'lost' | 'overdue' | 'pending_tasks', number>;
  by_stage: { stage_id: string; leads: number }[];
  by_source: { source: string; leads: number; won: number }[];
  by_month: { month: string; leads: number; won: number }[];
  by_owner: { owner_id: string | null; leads: number; won: number; lost: number; overdue: number; visits: number }[];
  visits: { visited: number; visited_booked: number; booked: number };
  lost_reasons: { reason: string; leads: number }[];
  follow_up: { overdue: number; planned: number; none: number; tasks_on_time: number; tasks_late: number; tasks_overdue: number };
}

export interface ActivityLogRow extends CrmHistory {
  lead_id: string;
  lead?: { name: string; lead_no: string } | null;
}

export interface ExportLogRow {
  id: number;
  by_id: string | null;
  at: string;
  format: string;
  row_count: number;
}

export interface OwnerCompanyRow {
  company_name: string;
  company_code: string;
  enabled: boolean;
  users: number;
  leads: number;
  open_leads: number;
  won: number;
  lost: number;
  last_activity: string | null;
}

export interface CrmTemplate {
  id: string;
  channel: 'whatsapp' | 'email';
  name: string;
  subject: string | null;
  body: string;
  active: boolean;
}

export interface WebsiteForm {
  enabled: boolean;
  created_at: string;
  last_received_at: string | null;
}

export interface IntakeLogRow {
  id: number;
  at: string;
  ok: boolean;
  message: string;
}

export interface ScoreParts {
  weights: Partial<Record<ScoreFactor, number>>;
  fractions: Partial<Record<ScoreFactor, number>>;
}
