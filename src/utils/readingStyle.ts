// How a reader likes to read: bigger letters and a softer or dark page. Chosen by the reader, kept on their own phone or
// computer, and used wherever written content is shown. Nothing is saved on the server and the writing itself is not changed.

import { useSyncExternalStore } from 'react';

export type Paper = 'white' | 'cream' | 'night';
export const PAPERS: { id: Paper; label: string }[] = [
  { id: 'white', label: 'White' },
  { id: 'cream', label: 'Cream' },
  { id: 'night', label: 'Night' },
];
export const TEXT_SIZES = [0.9, 1, 1.15, 1.3, 1.5];

export interface ReadingStyle { size: number; paper: Paper }
export const USUAL_STYLE: ReadingStyle = { size: 1, paper: 'white' };

const KEY = 'rt.reading.v1';

/** Anything saved by an older version (or spoilt) falls back to the usual look. */
export function cleanReadingStyle(value: unknown): ReadingStyle {
  const v = (value ?? {}) as Partial<ReadingStyle>;
  return {
    size: TEXT_SIZES.includes(v.size as number) ? (v.size as number) : USUAL_STYLE.size,
    paper: PAPERS.some((p) => p.id === v.paper) ? (v.paper as Paper) : USUAL_STYLE.paper,
  };
}

/** The next size up or down; stays put at the smallest and the biggest. */
export function stepSize(size: number, by: 1 | -1): number {
  const at = TEXT_SIZES.indexOf(size);
  const from = at < 0 ? TEXT_SIZES.indexOf(USUAL_STYLE.size) : at;
  return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, from + by))];
}

let current: ReadingStyle | null = null;
const listeners = new Set<() => void>();

export function getReadingStyle(): ReadingStyle {
  if (!current) {
    try { current = cleanReadingStyle(JSON.parse(localStorage.getItem(KEY) ?? 'null')); }
    catch { current = USUAL_STYLE; }
  }
  return current;
}

export function setReadingStyle(change: Partial<ReadingStyle>) {
  current = cleanReadingStyle({ ...getReadingStyle(), ...change });
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private window: lasts until the page is closed */ }
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };

export function useReadingStyle(): ReadingStyle {
  return useSyncExternalStore(subscribe, getReadingStyle, () => USUAL_STYLE);
}

/** Pictures worth opening big: not shapes or drawn boxes, not little icons, not ones that are links or buttons. */
export function canEnlarge(picture: { src: string; width: number; height: number; taken: boolean }): boolean {
  if (picture.taken || !picture.src || picture.src.startsWith('data:image/svg')) return false;
  return picture.width >= 90 && picture.height >= 60;
}

/** Is there a photograph in this writing (drawn shapes do not count)? */
export const hasPhotos = (html: string) => /<img\b(?![^>]*\ssrc=["']data:image\/svg)/i.test(html);
