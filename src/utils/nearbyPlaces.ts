// Places around a project (schools, hospitals, metro ...) from OpenStreetMap through the free Overpass service.
// Distances are straight-line ("as the crow flies"), which is what the map shows; road distance is longer.

export type PlaceKind = 'school' | 'hospital' | 'transit' | 'mall' | 'market' | 'bank' | 'fuel' | 'park';

export const PLACE_KINDS: { kind: PlaceKind; label: string; icon: string; color: string }[] = [
  { kind: 'school', label: 'Schools & colleges', icon: '🎓', color: '#2563eb' },
  { kind: 'hospital', label: 'Hospitals', icon: '🏥', color: '#dc2626' },
  { kind: 'transit', label: 'Metro / railway / bus', icon: '🚇', color: '#7c3aed' },
  { kind: 'mall', label: 'Malls', icon: '🛍️', color: '#db2777' },
  { kind: 'market', label: 'Markets & supermarkets', icon: '🛒', color: '#ea580c' },
  { kind: 'bank', label: 'Banks & ATMs', icon: '🏦', color: '#0891b2' },
  { kind: 'fuel', label: 'Petrol pumps', icon: '⛽', color: '#ca8a04' },
  { kind: 'park', label: 'Parks', icon: '🌳', color: '#16a34a' },
];

export interface NearbyPlace { id: string; kind: PlaceKind; name: string; lat: number; lng: number; metres: number }

// Free public OpenStreetMap servers - any one of them can be busy, so we try the next.
const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const CACHE_DAYS = 7;

function cacheKey(lat: number, lng: number, radius: number): string { return `nearby:${lat.toFixed(4)},${lng.toFixed(4)},${radius}`; }

function readCache(key: string): NearbyPlace[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { at, places } = JSON.parse(raw) as { at: number; places: NearbyPlace[] };
    return Date.now() - at < CACHE_DAYS * 86400000 ? places : null;
  } catch { return null; }
}

function writeCache(key: string, places: NearbyPlace[]): void {
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), places })); } catch { /* storage full or blocked - fine */ }
}

export function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** Which of our groups an OpenStreetMap place belongs to (null = not one we show). */
export function kindOf(tags: Record<string, string>): PlaceKind | null {
  if (['school', 'college', 'university'].includes(tags.amenity)) return 'school';
  if (['hospital', 'clinic'].includes(tags.amenity)) return 'hospital';
  if (tags.railway === 'station' || tags.station === 'subway' || tags.public_transport === 'station' || tags.highway === 'bus_station') return 'transit';
  if (tags.shop === 'mall') return 'mall';
  if (tags.shop === 'supermarket' || tags.amenity === 'marketplace') return 'market';
  if (tags.amenity === 'bank' || tags.amenity === 'atm') return 'bank';
  if (tags.amenity === 'fuel') return 'fuel';
  if (tags.leisure === 'park') return 'park';
  return null;
}

function buildQuery(lat: number, lng: number, radius: number): string {
  const a = `(around:${radius},${lat},${lng})`;
  return `[out:json][timeout:25];(
nwr["amenity"~"^(school|college|university|hospital|clinic|bank|fuel|marketplace)$"]${a};
nwr["railway"="station"]${a};
nwr["public_transport"="station"]${a};
nwr["highway"="bus_station"]${a};
nwr["shop"~"^(mall|supermarket)$"]${a};
nwr["leisure"="park"]${a};
);out center 400;`;
}

type OverpassElement = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** Asks one server; rejects when it is busy, slow, or answers with an error page instead of data. */
async function askServer(url: string, body: string, stop: AbortSignal): Promise<OverpassElement[]> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.any([stop, AbortSignal.timeout(30000)]) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = JSON.parse(await res.text()) as { elements?: OverpassElement[] };
  if (!Array.isArray(json.elements)) throw new Error('No data');
  return json.elements;
}

/** Nearest places (up to `perKind` of each group) within `radius` metres. Throws when the service is unreachable. */
export async function loadNearbyPlaces(lat: number, lng: number, radius = 3000, perKind = 8): Promise<NearbyPlace[]> {
  const key = cacheKey(lat, lng, radius);
  const cached = readCache(key);
  if (cached) return cached;
  const body = `data=${encodeURIComponent(buildQuery(lat, lng, radius))}`;
  // ask every server at once - the first good answer wins (they are free public servers and any can be busy)
  const stop = new AbortController();
  let elements: OverpassElement[];
  try {
    elements = await Promise.any(OVERPASS_URLS.map((u) => askServer(u, body, stop.signal)));
  } catch {
    throw new Error('Nearby places could not be loaded.');
  } finally {
    stop.abort();
  }
  const seen = new Set<string>();
  const out: NearbyPlace[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = kindOf(tags);
    const plat = el.lat ?? el.center?.lat;
    const plng = el.lon ?? el.center?.lon;
    if (!kind || plat === undefined || plng === undefined) continue;
    const name = (tags['name:en'] || tags.name || '').trim();
    if (!name && kind !== 'fuel') continue; // unnamed places are not useful to read
    const dedupe = `${kind}:${name.toLowerCase()}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ id: `${el.type}${el.id}`, kind, name: name || 'Petrol pump', lat: plat, lng: plng, metres: distanceMetres(lat, lng, plat, plng) });
  }
  out.sort((x, y) => x.metres - y.metres);
  const counts: Record<string, number> = {};
  const result = out.filter((p) => { counts[p.kind] = (counts[p.kind] ?? 0) + 1; return counts[p.kind] <= perKind; });
  writeCache(key, result);
  return result;
}

/** Finds a place by name or address (OpenStreetMap Nominatim) - used by the admin to place a project. */
export async function searchPlace(query: string): Promise<{ lat: number; lng: number; label: string }[]> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Search is not available right now.');
  const rows = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  return rows.map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), label: r.display_name }));
}
