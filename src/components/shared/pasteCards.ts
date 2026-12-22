// ChatGPT shows some answers as a drawn card ("1. Quality Leads  ↓  2. Customer Conversations ..."), but what it copies is
// only the words: no box, no arrows, no alignment. This rebuilds that look on paste, as a "Flow box" the writer can edit.
// A step is a block holding a bold title line followed by a plain line; a run of steps becomes one box.

const GREY = '#64748B';
const centred = (inner: string) => `<p style="text-align: center">${inner}</p>`;
const grey = (inner: string) => `<span style="color: ${GREY}">${inner}</span>`;

interface Step { title: string; detail: string; number: number | null }

function readStep(el: Element): Step | null {
  if (el.tagName !== 'DIV') return null;
  const head = el.firstElementChild;
  if (!head || head.tagName !== 'P') return null;
  const title = (head.textContent ?? '').trim();
  const bold = Array.from(head.querySelectorAll('strong, b')).map((b) => b.textContent ?? '').join('').trim();
  if (!title || bold !== title) return null;
  const rest = Array.from(el.childNodes).filter((n) => n !== head);
  const box = el.ownerDocument.createElement('div');
  rest.forEach((n) => box.appendChild(n.cloneNode(true)));
  if (box.querySelector('p, div, ul, ol, table, pre, h1, h2, h3, h4, h5, h6, img')) return null;
  if (!(box.textContent ?? '').trim()) return null;
  const n = /^(\d{1,2})\s*[.)]/.exec(title);
  return { title: head.innerHTML, detail: box.innerHTML, number: n ? Number(n[1]) : null };
}

/** Arrows only where the steps are numbered one after another: otherwise the blocks are just cards, not a flow. */
function boxHtml(steps: Step[]): string {
  const inOrder = steps.every((s, i) => s.number !== null && s.number === (steps[0].number as number) + i);
  const parts = steps.map((s) => centred(s.title) + centred(grey(s.detail)));
  return `<table class="rt-table-flow"><tbody><tr><td>${parts.join(centred(grey(inOrder ? '↓' : '·')))}</td></tr></tbody></table>`;
}

export function flowCardsFromPaste(html: string): string {
  if (!/<div/i.test(html) || !/<(strong|b)\b/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let changed = false;
  for (const parent of [doc.body, ...Array.from(doc.body.querySelectorAll('div'))]) {
    if (parent.closest('table')) continue;
    let run: { el: Element; step: Step }[] = [];
    const finish = () => {
      if (run.length >= 2) {
        const holder = doc.createElement('template');
        holder.innerHTML = boxHtml(run.map((r) => r.step));
        run[0].el.before(holder.content);
        run.forEach((r) => r.el.remove());
        changed = true;
      }
      run = [];
    };
    for (const child of Array.from(parent.children)) {
      const step = readStep(child);
      if (step) run.push({ el: child, step });
      else finish();
    }
    finish();
  }
  return changed ? doc.body.innerHTML : html;
}
