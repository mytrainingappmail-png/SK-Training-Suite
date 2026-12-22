// Lead CRM (premium add-on).

export type CrmRole = 'admin' | 'member';

export interface CrmAccess {
  role: CrmRole | null;
  employee_id: string;
  company_id: string;
  is_company_admin: boolean;
  has_team: boolean;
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
}

export interface CrmSettings {
  team_leader_can_reassign: boolean;
  country_code: string;
}

export type OptionKind = 'source' | 'property_type' | 'configuration' | 'timeline' | 'buyer_type' | 'category' | 'possession' | 'funding';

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
  next_follow_up_at: string | null;
  archived_at: string | null;
  created_at: string;
}

export interface CrmHistory {
  id: number;
  at: string;
  by_id: string | null;
  action: 'created' | 'assigned' | 'stage' | 'edited' | 'follow_up' | 'archived' | 'restored';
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
  sort: 'created_at' | 'name' | 'next_follow_up_at';
  page: number;
  pageSize: number;
}
