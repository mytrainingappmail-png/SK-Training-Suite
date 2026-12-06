// A 3D map of a project's location with the surroundings: roads, buildings in 3D, and the nearest schools, hospitals,
// metro / railway, malls, markets, banks, petrol pumps and parks (OpenStreetMap data, free). Used by employees (read only)
// and by the admin (`onPick` - tap the map or drag the pin to place the project).
//
// Loaded lazily (it pulls in the map library), so screens that never show a map stay light.

import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// The map's background worker is bundled by Vite (with its shared code) and handed to the library by address.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);

import { PLACE_KINDS, formatDistance, loadNearbyPlaces } from '../../utils/nearbyPlaces';
import type { NearbyPlace, PlaceKind } from '../../utils/nearbyPlaces';

// Free vector map style with 3D buildings (OpenFreeMap, built on OpenStreetMap).
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function pinElement(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = '<svg width="38" height="50" viewBox="0 0 38 50" xmlns="http://www.w3.org/2000/svg"><path d="M19 49C19 49 3 31 3 19a16 16 0 1 1 32 0c0 12-16 30-16 30z" fill="#dc2626" stroke="#fff" stroke-width="3"/><circle cx="19" cy="19" r="6.5" fill="#fff"/></svg>';
  el.style.cursor = 'pointer';
  el.style.filter = 'drop-shadow(0 3px 4px rgba(0,0,0,.35))';
  return el;
}

function placeElement(icon: string, color: string): HTMLElement {
  const el = document.createElement('div');
  el.textContent = icon;
  el.style.cssText = `width:30px;height:30px;border-radius:9999px;background:#fff;border:2.5px solid ${color};display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 2px 5px rgba(0,0,0,.3);cursor:pointer`;
  return el;
}

export default function ProjectLocationMap({
  lat, lng, name, label, onPick, places: stored, onPlaces, nearby = true, className = '',
}: {
  lat: number; lng: number; name?: string; label?: string;
  /** Admin mode: tapping the map or dragging the pin reports the new spot. */
  onPick?: (lat: number, lng: number) => void;
  /** Places already looked up and saved with the project - shown at once; when missing they are looked up now. */
  places?: NearbyPlace[] | null;
  /** Admin: called with freshly looked-up places so they can be saved with the project. */
  onPlaces?: (places: NearbyPlace[]) => void;
  nearby?: boolean;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const placeMarkers = useRef<maplibregl.Marker[]>([]);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onPlacesRef = useRef(onPlaces);
  onPlacesRef.current = onPlaces;
  const hasStored = !!stored;
  const storedRef = useRef(stored);
  storedRef.current = stored;

  const [tilted, setTilted] = useState(true);
  const [mapError, setMapError] = useState('');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [retry, setRetry] = useState(0);
  const [placesState, setPlacesState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [shown, setShown] = useState<Set<PlaceKind>>(() => new Set(['school', 'hospital', 'transit', 'mall']));

  // create the map once
  useEffect(() => {
    if (!boxRef.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({ container: boxRef.current, style: MAP_STYLE, center: [lng, lat], zoom: 15.6, pitch: 60, bearing: -20, attributionControl: { compact: true } });
    } catch {
      setMapError('The map could not start on this device.');
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('error', (e) => { if (!map.loaded() && /style|tile|fetch/i.test(String(e.error?.message ?? ''))) setMapError('The map could not load. Check the internet connection and try again.'); });
    const pin = new maplibregl.Marker({ element: pinElement(), anchor: 'bottom', draggable: !!onPickRef.current }).setLngLat([lng, lat]).addTo(map);
    pin.on('dragend', () => { const p = pin.getLngLat(); onPickRef.current?.(p.lat, p.lng); });
    map.on('click', (e) => { if (onPickRef.current) onPickRef.current(e.lngLat.lat, e.lngLat.lng); });
    mapRef.current = map;
    pinRef.current = pin;
    return () => { placeMarkers.current.forEach((m) => m.remove()); placeMarkers.current = []; map.remove(); mapRef.current = null; pinRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the pin moved (admin typed new numbers / searched / tapped)
  useEffect(() => {
    pinRef.current?.setLngLat([lng, lat]);
    mapRef.current?.easeTo({ center: [lng, lat], duration: 600 });
  }, [lat, lng]);

  // nearby places for this spot
  useEffect(() => {
    if (!nearby) return;
    if (storedRef.current && retry === 0) { setPlaces(storedRef.current); setPlacesState('idle'); return; }
    let cancelled = false;
    setPlacesState('loading');
    const t = setTimeout(() => {
      loadNearbyPlaces(lat, lng)
        .then((p) => { if (!cancelled) { setPlaces(p); setPlacesState('idle'); onPlacesRef.current?.(p); } })
        .catch(() => { if (!cancelled) { setPlaces([]); setPlacesState('error'); } });
    }, onPick ? 800 : 0); // while the admin is still moving the pin, wait a moment
    return () => { cancelled = true; clearTimeout(t); };
  }, [lat, lng, nearby, onPick, retry, hasStored]);

  const visible = useMemo(() => places.filter((p) => shown.has(p.kind)), [places, shown]);

  // markers for the ticked groups
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    placeMarkers.current.forEach((m) => m.remove());
    placeMarkers.current = visible.map((p) => {
      const meta = PLACE_KINDS.find((k) => k.kind === p.kind)!;
      const popup = new maplibregl.Popup({ offset: 18, closeButton: false }).setText(`${p.name} · ${formatDistance(p.metres)}`);
      return new maplibregl.Marker({ element: placeElement(meta.icon, meta.color) }).setLngLat([p.lng, p.lat]).setPopup(popup).addTo(map);
    });
  }, [visible]);

  function toggleTilt() {
    const next = !tilted;
    setTilted(next);
    mapRef.current?.easeTo({ pitch: next ? 60 : 0, bearing: next ? -20 : 0, duration: 700 });
  }
  function spin() { const m = mapRef.current; if (m) m.easeTo({ bearing: m.getBearing() + 60, duration: 900 }); }
  function recentre() { mapRef.current?.easeTo({ center: [lng, lat], zoom: 15.6, duration: 700 }); }
  function flyTo(p: NearbyPlace) { mapRef.current?.easeTo({ center: [p.lng, p.lat], zoom: 17, duration: 700 }); }
  function toggleKind(k: PlaceKind) { setShown((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; }); }

  const countOf = (k: PlaceKind) => places.filter((p) => p.kind === k).length;

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
        <div ref={boxRef} className="h-[360px] w-full sm:h-[460px]" />
        {mapError && <div className="absolute inset-0 flex items-center justify-center bg-white/90 p-6 text-center text-sm text-red-700">{mapError}</div>}
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <button type="button" onClick={toggleTilt} className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow ring-1 ring-slate-200 hover:bg-white">{tilted ? '🗺️ Flat map' : '🏙️ 3D view'}</button>
          <button type="button" onClick={spin} className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow ring-1 ring-slate-200 hover:bg-white">🔄 Rotate</button>
          <button type="button" onClick={recentre} className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow ring-1 ring-slate-200 hover:bg-white">📍 Project</button>
        </div>
        {(name || label) && (
          <div className="pointer-events-none absolute bottom-6 left-3 max-w-[70%] rounded-xl bg-slate-900/85 px-3 py-2 text-white shadow">
            {name && <p className="text-sm font-bold leading-tight">{name}</p>}
            {label && <p className="mt-0.5 text-[11px] leading-snug text-white/80">{label}</p>}
          </div>
        )}
      </div>

      {nearby && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Around the project (within 3 km)</p>
            {placesState === 'loading' && <span className="text-xs text-slate-400">Finding places…</span>}
            {onPlaces && placesState !== 'loading' && <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-xs font-bold text-indigo-600 underline">↻ Look up again</button>}
            {placesState === 'error' && <span className="text-xs text-amber-600">Nearby places could not be loaded right now — the map still works. <button type="button" onClick={() => setRetry((n) => n + 1)} className="font-bold underline">Try again</button></span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {PLACE_KINDS.map((k) => {
              const on = shown.has(k.kind);
              return (
                <button key={k.kind} type="button" onClick={() => toggleKind(k.kind)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${on ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                  {k.icon} {k.label}{places.length > 0 ? ` (${countOf(k.kind)})` : ''}
                </button>
              );
            })}
          </div>
          {visible.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {visible.map((p) => {
                const meta = PLACE_KINDS.find((k) => k.kind === p.kind)!;
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => flyTo(p)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50">
                      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-base" style={{ background: `${meta.color}1a` }}>{meta.icon}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{p.name}</span>
                      <span className="flex-shrink-0 text-xs font-bold text-slate-500">{formatDistance(p.metres)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {visible.length > 0 && <p className="mt-2 text-[11px] text-slate-400">Distances are in a straight line; by road it is a little more. Map data © OpenStreetMap contributors.</p>}
        </div>
      )}
    </div>
  );
}
