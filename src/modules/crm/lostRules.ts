import type { CrmAccess, CrmLostRequest } from '../../types/crm';

/** A team leader (for their team) or a CRM admin decides; nobody decides their own. The database checks this again. */
export const canDecide = (request: CrmLostRequest, access: CrmAccess, ownerId: string | null | undefined) =>
  request.status === 'pending' &&
  (access.role === 'admin' || (access.has_team && request.requested_by !== access.employee_id && ownerId !== access.employee_id));
