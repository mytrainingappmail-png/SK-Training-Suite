// A video link (YouTube, Vimeo, Loom, Google Drive or a video file) in a lesson or any written content shows a player
// right there, so the reader never has to leave the page. Only what the reader sees changes - the saved content keeps the
// link as the author wrote it.

export interface VideoEmbed {
  /** 'frame' = the video site's own player, 'file' = a video file played by the browser */
  kind: 'frame' | 'file';
  provider: 'youtube' | 'vimeo' | 'loom' | 'drive' | 'file';
  src: string;
}

/** "90", "90s" or "1m30s" from a shared link, in seconds. */
function startSeconds(value: string | null): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value ?? '');
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

export function videoEmbed(address: string | null | undefined): VideoEmbed | null {
  let u: URL;
  try { u = new URL((address ?? '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const path = u.pathname;

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? path.split('/')[1]
      : path === '/watch' ? u.searchParams.get('v') : /^\/(?:embed|shorts|live)\/([^/]+)/.exec(path)?.[1];
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    const start = startSeconds(u.searchParams.get('t') ?? u.searchParams.get('start'));
    return { kind: 'frame', provider: 'youtube', src: `https://www.youtube.com/embed/${id}${start ? `?start=${start}` : ''}` };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /^\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?\/?$/i.exec(path);
    if (!m) return null;
    const secret = m[2] ?? u.searchParams.get('h'); // unlisted videos need it
    return { kind: 'frame', provider: 'vimeo', src: `https://player.vimeo.com/video/${m[1]}${secret ? `?h=${encodeURIComponent(secret)}` : ''}` };
  }
  if (host === 'loom.com') {
    const id = /^\/(?:share|embed)\/([a-f0-9]{16,})/i.exec(path)?.[1];
    return id ? { kind: 'frame', provider: 'loom', src: `https://www.loom.com/embed/${id}` } : null;
  }
  if (host === 'drive.google.com') {
    const id = /^\/file\/d\/([\w-]+)/.exec(path)?.[1] ?? (path === '/open' ? u.searchParams.get('id') : null);
    return id && /^[\w-]+$/.test(id) ? { kind: 'frame', provider: 'drive', src: `https://drive.google.com/file/d/${id}/preview` } : null;
  }
  return /\.(mp4|webm|mov|m4v|ogv)$/i.test(path) ? { kind: 'file', provider: 'file', src: u.href } : null;
}

const MAYBE_VIDEO = /youtu|vimeo\.com|loom\.com|drive\.google\.com|\.(mp4|webm|mov|m4v|ogv)/i;
const ONLY_ADDRESS = /^https?:\/\/\S+$/i;
const plain = (s: string | null | undefined) => (s ?? '').trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

function playerFor(video: VideoEmbed, address: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'video-link-player';
  box.setAttribute('data-video-url', address);
  if (video.kind === 'file') {
    const v = document.createElement('video');
    v.setAttribute('controls', '');
    v.setAttribute('controlsList', 'nodownload');
    v.setAttribute('playsinline', '');
    v.setAttribute('preload', 'metadata');
    v.setAttribute('src', video.src);
    box.append(v);
  } else {
    const f = document.createElement('iframe');
    f.setAttribute('src', video.src);
    f.setAttribute('title', 'Video');
    f.setAttribute('loading', 'lazy');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
    f.setAttribute('allowfullscreen', '');
    box.append(f);
  }
  return box;
}

/** Adds a player for every video link in already-cleaned HTML. */
export function addVideoPlayers(html: string): string {
  if (!html || !MAYBE_VIDEO.test(html) || typeof document === 'undefined') return html;
  const box = document.createElement('template'); // nothing inside a template loads or runs
  box.innerHTML = html;
  const root = box.content;

  // an address standing on its own line as ordinary words
  root.querySelectorAll('p, li, td, th, div').forEach((el) => {
    const text = el.textContent?.trim() ?? '';
    if (el.children.length === 0 && ONLY_ADDRESS.test(text) && videoEmbed(text)) {
      const a = document.createElement('a');
      a.setAttribute('href', text);
      a.textContent = text;
      el.textContent = '';
      el.append(a);
    }
  });

  const shown = new Set<string>();
  const lastAfter = new Map<Element, Element>();
  let changed = false;
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    const video = videoEmbed(href);
    if (!video) return;
    changed = true;
    const line = a.closest('p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, figure, div');
    const alone = !line || (line.textContent?.trim() === a.textContent?.trim() && !line.querySelector('img'));
    const bare = plain(a.textContent) === plain(href);
    if (!shown.has(video.src)) {
      shown.add(video.src);
      const player = playerFor(video, href);
      if (!line) a.after(player);
      else if (/^(LI|TD|TH|DIV)$/.test(line.tagName)) line.append(player);
      else { (lastAfter.get(line) ?? line).after(player); lastAfter.set(line, player); }
    }
    // a Drive link may be a document rather than a video, so it stays as a link too
    if (video.provider === 'drive') return;
    // the player is here now, so the link must not open another window
    if (bare && alone) {
      a.remove();
      if (line && line.tagName === 'P' && !line.textContent?.trim() && !line.querySelector('img')) line.remove();
    } else {
      const words = document.createElement('span');
      words.className = 'video-link-title';
      if (bare) words.textContent = '▶ video below';
      else words.append(...Array.from(a.childNodes));
      a.replaceWith(words);
    }
  });
  return changed ? box.innerHTML : html;
}
