// A clock that ticks each minute, and the company's "contact a new lead within N hours" rule.

import { useEffect, useState } from 'react';
import { listAutomation } from '../../repositories/crm/crmRepository';
import { replyHours } from '../../utils/crmSignals';

export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** null while loading, when the rule is switched off, or if it could not be read: no countdown then. */
export function useReplyHours(companyId: string): number | null {
  const [hours, setHours] = useState<number | null>(null);
  useEffect(() => {
    listAutomation(companyId).then((rules) => setHours(replyHours(rules))).catch(() => setHours(null));
  }, [companyId]);
  return hours;
}
