// How long a piece of reading takes, worked out from its words.

/** Used only if the owner's reading speed cannot be read. */
export const DEFAULT_WORDS_PER_MINUTE = 200;

export function countWords(html: string): number {
  return (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').split(/\s+/).filter(Boolean).length;
}

/** The owner's setting as a number; anything silly falls back to the normal speed. */
export function wordsPerMinute(value: string | number | null | undefined): number {
  const n = Math.round(Number(value));
  return n >= 50 && n <= 600 ? n : DEFAULT_WORDS_PER_MINUTE;
}

/** Minutes for all these texts together: exact below 10, in steps of 5 from 10 up. null = nothing to read. */
export function autoMinutes(htmls: string[], wpm: number = DEFAULT_WORDS_PER_MINUTE): number | null {
  const words = htmls.reduce((sum, h) => sum + countWords(h), 0);
  if (words === 0) return null;
  const minutes = Math.max(1, Math.round(words / wpm));
  return minutes < 10 ? minutes : Math.round(minutes / 5) * 5;
}

/** One part's share of the section's total time (so the cards add up to what the heading says). */
export function shareOfMinutes(partHtml: string, allHtmls: string[], totalMinutes: number): number {
  const all = allHtmls.reduce((sum, h) => sum + countWords(h), 0);
  return all === 0 ? 1 : Math.max(1, Math.round((totalMinutes * countWords(partHtml)) / all));
}
