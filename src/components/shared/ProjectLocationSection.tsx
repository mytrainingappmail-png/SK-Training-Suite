// Employee side: the "Location & surroundings" card of a project (hidden when the project has no location).

import { Suspense, lazy } from 'react';

import type { NearbyPlace } from '../../utils/nearbyPlaces';

const ProjectLocationMap = lazy(() => import('./ProjectLocationMap'));

export default function ProjectLocationSection({ latitude, longitude, label, places, name }: { latitude?: number | null; longitude?: number | null; label?: string; places?: NearbyPlace[] | null; name: string }) {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) return null;
  return (
    <div className="space-y-2 border-t border-slate-100 pt-4">
      <h3 className="text-sm font-bold text-slate-800">📍 Location &amp; surroundings</h3>
      <Suspense fallback={<p className="rounded-2xl bg-slate-50 py-10 text-center text-sm text-slate-400">Loading map…</p>}>
        <ProjectLocationMap lat={latitude} lng={longitude} places={places} name={name} label={label || undefined} />
      </Suspense>
    </div>
  );
}
