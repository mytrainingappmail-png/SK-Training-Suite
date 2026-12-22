import type { CrmHistory } from '../../types/crm';

export const HISTORY_ACTIONS: Record<CrmHistory['action'], string> = {
  created: 'Lead created', assigned: 'Assigned', stage: 'Stage changed', edited: 'Details edited', follow_up: 'Follow-up', archived: 'Archived',
  restored: 'Restored', lost_requested: 'Closed Lost requested', lost_approved: 'Closed Lost approved', lost_rejected: 'Closed Lost rejected',
  note_edited: 'Note edited', document: 'Document added', enquiry: 'Enquired again',
};
