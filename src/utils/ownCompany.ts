// The signed-in person's own company. Company dropdowns start on it (nothing to choose, and no picking a look-alike name by
// mistake) and mark it "(your own)".

import { getCurrentUser } from '../services/auth/session';

export function ownCompanyId(): string {
  return getCurrentUser()?.companyId ?? '';
}

export function companyLabel(company: { id: string; company_name: string }): string {
  return company.id === ownCompanyId() ? `${company.company_name} (your own)` : company.company_name;
}

/** Own company when it is in the list, otherwise the first one. */
export function preferredCompanyId(companies: { id: string }[]): string {
  const own = ownCompanyId();
  return companies.some((c) => c.id === own) ? own : companies[0]?.id ?? '';
}
