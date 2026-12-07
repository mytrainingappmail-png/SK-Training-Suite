// Reading a place out of what an admin pastes: "26.9124, 75.7873", or a Google Maps link. Pure text work, no network -
// also used by the Worker, which opens Google's short links (maps.app.goo.gl/...) to find the full address behind them.

export interface PastedPlace { lat: number; lng: number; name?: string }

/** True for a Google Maps short or full link (the kind we can look inside). */
export function isGoogleMapsLink(text: string): boolean {
  return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.|maps\.)?google\.[a-z.]+\/maps|g\.co\/kgs)\b/i.test(text.trim());
}

/** Reads "26.9124, 75.7873", or a Google Maps link that already holds the numbers (@26.9,75.7 or !3d26.9!4d75.7). */
export function parseCoordinates(text: string): PastedPlace | null {
  const t = text.trim();
  const patterns = [/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i, /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const lat = Number(m[1]); const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        const named = t.match(/\/maps\/place\/([^/@?]+)/);
        let name: string | undefined;
        if (named) { try { name = decodeURIComponent(named[1].replace(/\+/g, ' ')).trim() || undefined; } catch { name = undefined; } }
        return { lat, lng, name };
      }
    }
  }
  return null;
}
