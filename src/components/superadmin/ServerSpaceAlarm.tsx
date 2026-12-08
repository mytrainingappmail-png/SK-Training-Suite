// The strip at the top of the app that warns the platform owner when space is running out. Nobody else ever sees it.

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { isPlatformOwner } from '../../services/platformTexts/platformTextService';
import { loadServerSpace } from '../../services/serverSpace/serverSpaceService';
import { formatBytes, meters } from '../../services/serverSpace/serverSpace';
import type { Meter } from '../../services/serverSpace/serverSpace';
import { ROUTES } from '../../constants/routes';

export default function ServerSpaceAlarm() {
  const [full, setFull] = useState<Meter[]>([]);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isPlatformOwner()
      .then((owner) => (owner ? loadServerSpace() : null))
      .then((s) => { if (s && !cancelled) setFull(meters(s.usage, s.limits).filter((m) => m.level > 0)); })
      .catch(() => { /* no alarm if it cannot be measured; the Server Space screen shows why */ });
    return () => { cancelled = true; };
  }, []);

  const level = Math.max(0, ...full.map((m) => m.level));
  // a warning can be closed for now; an "almost full" alarm stays
  if (level === 0 || (hidden && level < 2)) return null;

  return (
    <div role="alert" className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 text-sm font-semibold print:hidden ${level === 2 ? 'bg-red-600 text-white' : 'border border-amber-300 bg-amber-50 text-amber-900'}`}>
      <span className="min-w-0 flex-1">
        ⚠️ Server space {level === 2 ? 'is almost full' : 'is getting full'}: {full.map((m) => `${m.label.split(' (')[0]} ${m.percent}% (${formatBytes(m.leftBytes)} left)`).join(' · ')}
      </span>
      <Link to={`${ROUTES.ADMIN}/server-space`} className="underline">See details</Link>
      {level < 2 && <button type="button" onClick={() => setHidden(true)} aria-label="Close this warning" className="px-1">✕</button>}
    </div>
  );
}
