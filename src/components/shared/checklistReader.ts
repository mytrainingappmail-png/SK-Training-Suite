// Lets a reader tick the checklists inside any saved page. The ticks are remembered on that device only, matched by the
// words of the list, so this works on every screen that shows rich text without changing those screens.

const LIST = 'ul[data-type="taskList"]';
const KEY = 'rt-ticks:';

export function listKey(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${KEY}${text.length}:${h.toString(36)}`;
}

const boxesOf = (list: Element) => Array.from(list.querySelectorAll<HTMLInputElement>(':scope > li > label > input[type="checkbox"]'));
const inEditor = (el: Element) => !!el.closest('.ProseMirror, [contenteditable="true"]');
const textOf = (list: Element) => (list.textContent ?? '').replace(/\s+/g, ' ').trim();

function show(box: HTMLInputElement, on: boolean) {
  box.checked = on;
  box.closest('li')?.setAttribute('data-checked', on ? 'true' : 'false');
}

function restore(list: Element) {
  if (inEditor(list)) return;
  let saved: string | null = null;
  try { saved = localStorage.getItem(listKey(textOf(list))); } catch { return; }
  if (saved === null) { boxesOf(list).forEach((b) => show(b, b.closest('li')?.getAttribute('data-checked') === 'true')); return; }
  const ticked = new Set(saved.split(','));
  boxesOf(list).forEach((b, i) => show(b, ticked.has(String(i))));
}

/** Call once when the app starts. */
export function watchChecklists(doc: Document = document) {
  doc.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement | null;
    const list = box?.type === 'checkbox' ? box.closest(LIST) : null;
    if (!box || !list || inEditor(list)) return;
    show(box, box.checked);
    const ticked = boxesOf(list).map((b, i) => (b.checked ? i : -1)).filter((i) => i >= 0);
    try { localStorage.setItem(listKey(textOf(list)), ticked.join(',')); } catch { /* storage off: ticks last until the page closes */ }
  });
  new MutationObserver((changes) => {
    for (const c of changes) {
      c.addedNodes.forEach((n) => {
        if (!(n instanceof Element)) return;
        if (n.matches(LIST)) restore(n);
        n.querySelectorAll(LIST).forEach(restore);
      });
    }
  }).observe(doc.body, { childList: true, subtree: true });
}
