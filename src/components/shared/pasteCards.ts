// ChatGPT shows some answers as a drawing (numbered steps with arrows, a sales funnel, a chart of bars), but what it
// copies is only the words: no boxes, colours or bars. This rebuilds that look on paste, as a table the writer can edit.
// A card is a block holding a bold title line followed by a plain line; a run of two or more cards is one drawing.
import { barHtml } from './progressBar';
import { cardKind, barPercents } from './pasteCardsKind';

const GREY = '#64748B';
const WHITE = '#FFFFFF';
const LAST_STAGE = '#166534';

const centred = (inner: string) => `<p style="text-align: center">${inner}</p>`;
const coloured = (colour: string, inner: string) => `<span style="color: ${colour}">${inner}</span>`;
const table = (style: string, rows: string) => `<table class="rt-table-${style}"><tbody>${rows}</tbody></table>`;

interface Step { title: string; detail: string; titleText: string; detailText: string }

const BLOCKS = 'p, div, ul, ol, table, pre, h1, h2, h3, h4, h5, h6, img';

/** The card inside any plain wrappers around it (a DIV whose only content is another DIV). */
function unwrap(el: Element): Element {
  let inner = el;
  while (inner.children.length === 1 && inner.firstElementChild?.tagName === 'DIV' && (inner.textContent ?? '').trim() === (inner.firstElementChild.textContent ?? '').trim()) {
    inner = inner.firstElementChild;
  }
  return inner;
}

function readStep(el: Element): Step | null {
  if (el.tagName !== 'DIV') return null;
  const card = unwrap(el);
  const head = card.firstElementChild;
  if (!head || head.tagName !== 'P') return null;
  const titleText = (head.textContent ?? '').trim();
  const bold = Array.from(head.querySelectorAll('strong, b')).map((b) => b.textContent ?? '').join('').trim();
  if (!titleText || bold !== titleText) return null;
  const rest = Array.from(card.childNodes).filter((n) => n !== head && (n.textContent ?? '').trim() !== '');
  const box = el.ownerDocument.createElement('div');
  // the second line may be a paragraph of its own, or just words after the title
  const only = rest.length === 1 && rest[0].nodeName === 'P' ? (rest[0] as Element) : null;
  (only ? Array.from(only.childNodes) : rest).forEach((n) => box.appendChild(n.cloneNode(true)));
  if (box.querySelector(BLOCKS)) return null;
  const detailText = (box.textContent ?? '').trim();
  if (!detailText) return null;
  return { title: head.innerHTML, detail: box.innerHTML, titleText, detailText };
}

/** Numbered steps: one box, arrows between them. Arrows only where the numbers run one after another. */
function flowHtml(steps: Step[]): string {
  const numbers = steps.map((s) => /^(\d{1,2})\s*[.)]/.exec(s.titleText)?.[1]);
  const inOrder = numbers.every((n, i) => n !== undefined && Number(n) === Number(numbers[0]) + i);
  const parts = steps.map((s) => centred(s.title) + centred(coloured(GREY, s.detail)));
  return table('flow', `<tr><td>${parts.join(centred(coloured(GREY, inOrder ? '↓' : '·')))}</td></tr>`);
}

/** A funnel: one stage under another, the final stage filled green. */
function funnelHtml(steps: Step[]): string {
  return table('funnel', steps.map((s, i) => {
    const last = i === steps.length - 1;
    const cell = centred(last ? coloured(WHITE, s.title) : s.title) + centred(coloured(last ? WHITE : GREY, s.detail));
    return `<tr><td${last ? ` style="background-color: ${LAST_STAGE}"` : ''}>${cell}</td></tr>`;
  }).join(''));
}

/** A chart: label on the left, value on the right, and a bar under them as long as the value. */
function barsHtml(steps: Step[], percents: number[]): string {
  return table('bars', steps.map((s, i) =>
    `<tr><td><p>${s.title}</p></td><td><p style="text-align: right">${coloured(GREY, s.detail)}</p></td></tr>` +
    `<tr><td colspan="2">${barHtml(percents[i])}</td></tr>`,
  ).join(''));
}

function drawingHtml(steps: Step[]): string {
  const titles = steps.map((s) => s.titleText);
  const details = steps.map((s) => s.detailText);
  const kind = cardKind(titles, details);
  if (kind === 'bars') return barsHtml(steps, barPercents(titles, details) as number[]);
  return kind === 'funnel' ? funnelHtml(steps) : flowHtml(steps);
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
        holder.innerHTML = drawingHtml(run.map((r) => r.step));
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
