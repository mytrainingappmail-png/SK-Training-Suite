// The dark box around each chapter on the course edit page. Its border thickness and colour are set by the platform
// owner (stored as platform texts, one setting for every company); everybody else just sees the box.

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { DEFAULT_TEXTS, isPlatformOwner, loadPlatformText, savePlatformText } from '../../services/platformTexts/platformTextService';

export interface ChapterBox { width: number; color: string }

export const MAX_WIDTH = 12;

export function cleanWidth(v: string | number | null | undefined): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_WIDTH, Math.max(0, n)) : Number(DEFAULT_TEXTS.chapter_box_border_width);
}

export function cleanColor(v: string | null | undefined): string {
  const c = (v ?? '').trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : DEFAULT_TEXTS.chapter_box_border_color;
}

/** Style for the wrapper around one chapter card. */
export function chapterBoxStyle(box: ChapterBox): CSSProperties {
  return { border: `${box.width}px solid ${box.color}` };
}

export function useChapterBox(): { box: ChapterBox; owner: boolean; save: (next: ChapterBox) => Promise<ChapterBox> } {
  const [box, setBox] = useState<ChapterBox>({ width: cleanWidth(DEFAULT_TEXTS.chapter_box_border_width), color: DEFAULT_TEXTS.chapter_box_border_color });
  const [owner, setOwner] = useState(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([loadPlatformText('chapter_box_border_width'), loadPlatformText('chapter_box_border_color')])
      .then(([w, c]) => { if (alive) setBox({ width: cleanWidth(w), color: cleanColor(c) }); });
    void isPlatformOwner().then((o) => { if (alive) setOwner(o); });
    return () => { alive = false; };
  }, []);

  async function save(next: ChapterBox): Promise<ChapterBox> {
    const clean = { width: cleanWidth(next.width), color: cleanColor(next.color) };
    await savePlatformText('chapter_box_border_width', String(clean.width));
    await savePlatformText('chapter_box_border_color', clean.color);
    setBox(clean);
    return clean;
  }

  return { box, owner, save };
}

