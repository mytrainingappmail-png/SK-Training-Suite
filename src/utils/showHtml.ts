import { sanitizeHtml } from './sanitizeHtml';
import { addVideoPlayers } from './videoLinks';

/** Written content as a reader sees it: cleaned, with a player wherever there is a video link. */
export function showHtml(html: string | null | undefined): string {
  return addVideoPlayers(sanitizeHtml(html));
}
