// The looks a picture can be given. Effects of the same family replace each other (a picture is either round or
// rounded, one colour treatment at a time); different families add up.

export const PICTURE_EFFECTS: [string, string][] = [
  ['shadow', 'Shadow'], ['glow', 'Glow'], ['frame', 'Photo frame'], ['rounded', 'Round corners'], ['circle', 'Circle'],
  ['soft', 'Soft edges'], ['bw', 'Black & white'], ['sepia', 'Old photo'], ['bright', 'Brighter'], ['tilt', 'Tilt'],
];

const FAMILIES = [['shadow', 'glow'], ['rounded', 'circle', 'soft'], ['bw', 'sepia', 'bright']];

export function toggleEffect(current: unknown, key: string): string | null {
  const list = String(current ?? '').split(' ').filter(Boolean);
  const family = FAMILIES.find((f) => f.includes(key)) ?? [key];
  const next = list.includes(key) ? list.filter((k) => k !== key) : [...list.filter((k) => !family.includes(k)), key];
  return next.join(' ') || null;
}
