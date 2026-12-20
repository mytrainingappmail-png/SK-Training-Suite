// One shared read of the employee's learning activity for the home page cards (streak + today's tasks), so the two
// cards together make a single request. Call refresh() after something changes (for example a revision round).

import { useCallback, useEffect, useState } from 'react';
import { loadMyEngagement } from './engagementService';
import type { MyEngagement } from './engagementService';

let inflight: Promise<MyEngagement> | null = null;
let loadedAt = 0;

function shared(force: boolean): Promise<MyEngagement> {
  if (force || !inflight || Date.now() - loadedAt > 60_000) {
    loadedAt = Date.now();
    inflight = loadMyEngagement().catch((e) => { inflight = null; throw e; });
  }
  return inflight;
}

export function useMyEngagement(enabled = true): { data: MyEngagement | null; failed: boolean; refresh: () => void } {
  const [data, setData] = useState<MyEngagement | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    shared(tick > 0).then((d) => { if (alive) { setData(d); setFailed(false); } }).catch((e: unknown) => { console.warn('[engagement]', e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [enabled, tick]);

  return { data, failed, refresh };
}
