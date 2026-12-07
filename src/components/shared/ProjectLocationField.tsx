// Admin: set where a project is. Search a place or address, paste the coordinates / a Google Maps link, or tap the map.

import { Suspense, lazy, useState } from 'react';

import { searchPlace } from '../../utils/nearbyPlaces';
import { isGoogleMapsLink, parseCoordinates } from '../../utils/mapLink';
import type { PastedPlace } from '../../utils/mapLink';
import type { NearbyPlace } from '../../utils/nearbyPlaces';

const ProjectLocationMap = lazy(() => import('./ProjectLocationMap'));

const INPUT = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400';

export interface ProjectLocationValue { latitude: number | null; longitude: number | null; location_label: string; nearby_places: NearbyPlace[] | null }

export default function ProjectLocationField({ value, name, onChange }: { value: ProjectLocationValue; name: string; onChange: (v: ProjectLocationValue) => void }) {
  const [query, setQuery] = useState('');
  const [paste, setPaste] = useState('');
  const [results, setResults] = useState<{ lat: number; lng: number; label: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const has = value.latitude !== null && value.longitude !== null;

  function set(lat: number, lng: number, label?: string) {
    // a new spot means the stored nearby places no longer fit - the map looks them up again
    onChange({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)), location_label: label ?? value.location_label, nearby_places: null });
  }

  async function search() {
    if (!query.trim()) return;
    setBusy(true); setMsg(''); setResults([]);
    try {
      const rows = await searchPlace(query.trim());
      if (rows.length === 0) setMsg('Nothing found — try a nearby landmark or sector name, or paste the coordinates below.');
      setResults(rows);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Search failed.');
    } finally { setBusy(false); }
  }

  async function applyPaste() {
    setMsg('');
    let place: PastedPlace | null = parseCoordinates(paste);
    // a short Google link (maps.app.goo.gl/...) holds no numbers itself - our server opens it and reads the place behind it
    if (!place && isGoogleMapsLink(paste)) {
      setBusy(true);
      try {
        const res = await fetch(`/api/resolve-map-link?u=${encodeURIComponent(paste.trim())}`);
        if (res.ok) place = (await res.json()) as PastedPlace;
      } catch { /* shown below */ } finally { setBusy(false); }
    }
    if (!place) { setMsg('Could not read that link. In Google Maps press and hold the spot, then copy the two numbers at the top (like 26.9124, 75.7873) and paste them here.'); return; }
    set(place.lat, place.lng, value.location_label || place.name);
    setPaste('');
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div>
        <p className="text-sm font-bold text-slate-800">📍 Project location (3D map)</p>
        <p className="text-xs text-slate-500">Employees see the project on a 3D map with roads, nearby schools, hospitals, metro and more. Optional.</p>
      </div>

      <div className="flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search(); } }} placeholder="Search place or address, e.g. Sector 150 Noida" className={INPUT} />
        <button type="button" disabled={busy || !query.trim()} onClick={() => void search()} className="flex-shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">{busy ? '…' : 'Search'}</button>
      </div>
      {results.length > 0 && (
        <ul className="space-y-1">
          {results.map((r, i) => (
            <li key={i}>
              <button type="button" onClick={() => { set(r.lat, r.lng, value.location_label || r.label.split(',').slice(0, 3).join(',').trim()); setResults([]); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50">{r.label}</button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <input value={paste} onChange={(e) => setPaste(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void applyPaste(); } }} placeholder="…or paste coordinates / a Google Maps link" className={INPUT} />
        <button type="button" disabled={busy || !paste.trim()} onClick={() => void applyPaste()} className="flex-shrink-0 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50">Use</button>
      </div>
      {msg && <p className="text-xs text-amber-700">{msg}</p>}

      <label className="block text-xs font-semibold text-slate-500">Address line shown on the map (optional)
        <input value={value.location_label} onChange={(e) => onChange({ ...value, location_label: e.target.value })} placeholder="e.g. Sector 150, Noida, Uttar Pradesh" className={`${INPUT} mt-1`} />
      </label>

      {has ? (
        <>
          <p className="text-xs text-slate-500">Tap the map or drag the red pin to fine-tune the exact spot. <span className="font-mono text-slate-700">{value.latitude}, {value.longitude}</span></p>
          <Suspense fallback={<p className="py-8 text-center text-sm text-slate-400">Loading map…</p>}>
            <ProjectLocationMap lat={value.latitude!} lng={value.longitude!} name={name || undefined} label={value.location_label || undefined} onPick={(la, ln) => set(la, ln)} places={value.nearby_places} onPlaces={(p) => onChange({ ...value, nearby_places: p })} />
          </Suspense>
          <button type="button" onClick={() => onChange({ latitude: null, longitude: null, location_label: '', nearby_places: null })} className="text-xs font-semibold text-red-600 hover:underline">Remove location</button>
        </>
      ) : (
        <p className="text-xs text-slate-400">No location set — the project will show no map.</p>
      )}
    </div>
  );
}
