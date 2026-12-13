// One "Saved" / "Not saved" message for every screen.
// When the person presses a button such as Save / Update / Create / Delete (or submits a form, or flips a tick box), the app watches
// the changes it sends to the server right after. The message appears only once the server has actually answered, so "Saved" means
// saved. Nothing is shown for automatic background saving, and nothing at all if the button only opened a window.

export interface SaveNotice { id: number; ok: boolean; text: string }

type Kind = 'save' | 'delete';

/** How long after a press a change may still start (a picture may need preparing first). */
const ARM_MS = 4000;
/** Wait this long after the last answer, so a save made of several steps gives one message. */
const QUIET_MS = 700;

const SAVE_WORDS = /^(save|update|create|add|publish|unpublish|upload|submit|approve|reject|apply|assign|enroll|mark|confirm|send|change|rename|move|copy|duplicate|import|restore|set|enable|disable|activate|deactivate|hide|show|yes|ok|done)\b/i;
const DELETE_WORDS = /^(delete|remove|clear)\b/i;
/** Changes the app makes on its own - never worth a message. */
const BACKGROUND = /(audit|activity|_log|log_|login|session|presence|heartbeat|draft|analytics|usage)/i;
const READING_RPC = /^(get|list|fetch|check|is|has|can|search|count|load|find|my|resolve|verify|validate|report|preview)_/i;

export function pressKind(label: string): Kind | null {
  const words = label.replace(/^[^\p{L}]+/u, '').trim(); // buttons often start with an icon or "+"
  if (DELETE_WORDS.test(words)) return 'delete';
  return SAVE_WORDS.test(words) ? 'save' : null;
}

export function isWriteRequest(url: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  let path: string;
  try { path = new URL(url, 'http://local').pathname; } catch { return false; }
  const rpc = path.match(/\/rest\/v1\/rpc\/([^/]+)/);
  if (rpc) return !READING_RPC.test(rpc[1]) && !BACKGROUND.test(rpc[1]);
  const table = path.match(/\/rest\/v1\/([^/]+)/);
  if (table) return !BACKGROUND.test(table[1]);
  if (/\/storage\/v1\/object\//.test(path)) return !/\/object\/(list|sign|info|authenticated|public)\//.test(path);
  const fn = path.match(/\/functions\/v1\/([^/]+)/);
  if (fn) return !READING_RPC.test(fn[1].replace(/-/g, '_')) && !/(ai|translate|summary|chat|notify|email|alert|improve)/i.test(fn[1]);
  return m === 'PUT' && /\/auth\/v1\/user$/.test(path); // password / email change
}

// ── What is on screen ────────────────────────────────────────────────────────
const listeners = new Set<(n: SaveNotice) => void>();
export function onSaveNotice(fn: (n: SaveNotice) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// ── The watch that starts with a press ───────────────────────────────────────
let armedUntil = 0;
let kind: Kind = 'save';
let pending = 0;
let done = 0;
let failure: string | null = null;
let quietTimer: ReturnType<typeof setTimeout> | null = null;
let nextId = 1;

export function arm(next: Kind, now = Date.now()) {
  armedUntil = now + ARM_MS;
  kind = next;
}

function report() {
  if (pending > 0 || (done === 0 && failure === null)) return;
  const word = kind === 'delete' ? 'Deleted' : 'Saved';
  const notice: SaveNotice = failure === null
    ? { id: nextId++, ok: true, text: `${word} successfully` }
    : { id: nextId++, ok: false, text: `Not ${word.toLowerCase()}. ${failure}` };
  done = 0;
  failure = null;
  armedUntil = 0;
  listeners.forEach((fn) => fn(notice));
}

async function reasonFrom(res: Response): Promise<string> {
  try {
    const body = await res.clone().json() as { message?: unknown; error?: unknown };
    const text = typeof body.message === 'string' ? body.message : typeof body.error === 'string' ? body.error : '';
    if (text && text.length <= 140) return text;
  } catch { /* not a readable answer */ }
  return 'Please try again.';
}

let lastPress: Kind | null = null;
let deleteCheck: ((url: string, method: string, saving: boolean) => boolean) | null = null;
/** A last "are you sure?" asked just before a delete is sent. */
export function setDeleteCheck(fn: typeof deleteCheck) { deleteCheck = fn; }

/** Give this to a database client as its `fetch`: it behaves exactly like fetch and only watches. */
export async function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
  if (deleteCheck && !deleteCheck(url, method, lastPress === 'save')) {
    return new Response(JSON.stringify({ message: 'Delete cancelled.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
  if (Date.now() > armedUntil || !isWriteRequest(url, method)) return fetch(input, init);

  pending += 1;
  if (quietTimer) clearTimeout(quietTimer);
  try {
    const res = await fetch(input, init);
    if (res.ok) done += 1;
    else failure = await reasonFrom(res);
    return res;
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) failure = 'Please check your internet and try again.';
    throw err;
  } finally {
    pending -= 1;
    armedUntil = Date.now() + ARM_MS; // the next step of the same save still counts
    if (quietTimer) clearTimeout(quietTimer);
    quietTimer = setTimeout(report, QUIET_MS);
  }
}

/** Listens for the presses that mean "save this". Call once when the app starts. */
export function watchSavePresses(root: Document = document) {
  root.addEventListener('click', (e) => {
    const button = (e.target as Element | null)?.closest?.('button, [role="button"], input[type="submit"]');
    if (!button) return;
    const label = (button.textContent || (button as HTMLInputElement).value || '').trim()
      || button.getAttribute('aria-label') || button.getAttribute('title') || '';
    const k = pressKind(label);
    lastPress = k;
    if (k) arm(k);
  }, true);
  root.addEventListener('submit', () => arm('save'), true);
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (t?.type === 'checkbox' || t?.type === 'radio') arm('save');
  }, true);
}
