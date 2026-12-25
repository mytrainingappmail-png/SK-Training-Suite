// Turns a lesson's HTML into video slides: every heading starts a slide, and the words under it become short points (a
// sentence, a list item, a table row or a box each). Long sections continue on the next slide with the same title.

export type PointKind = 'text' | 'bullet' | 'step' | 'tip' | 'important' | 'remember' | 'example' | 'key' | 'goal' | 'fact' | 'quote';
export interface SlidePoint { text: string; kind: PointKind; n?: number }
export interface Slide { title: string; points: SlidePoint[]; image?: string }

const BOX_KINDS: PointKind[] = ['tip', 'important', 'remember', 'example', 'key', 'goal', 'fact', 'quote'];
const MAX_POINTS = 4;
const MAX_WORDS = 60;

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const sentencesOf = (s: string) => s.split(/(?<=[.!?\u0964])\s+/).map((x) => x.trim()).filter(Boolean);

export function htmlToSlides(html: string, fallbackTitle: string): Slide[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const slides: Slide[] = [];
  let cur: Slide = { title: fallbackTitle, points: [] };

  const flush = () => { if (cur.points.length > 0) slides.push(cur); };
  const add = (p: SlidePoint) => {
    if (!p.text) return;
    const total = cur.points.reduce((a, x) => a + wordCount(x.text), 0) + wordCount(p.text);
    if (cur.points.length >= MAX_POINTS || (cur.points.length > 0 && total > MAX_WORDS)) {
      const title = cur.title;
      flush();
      cur = { title, points: [] };
    }
    cur.points.push(p);
  };
  const image = (el: Element) => {
    const src = el.tagName.toLowerCase() === 'img' ? el.getAttribute('src') : el.querySelector('img')?.getAttribute('src');
    if (src && !cur.image) cur.image = src;
  };

  const walk = (parent: Element) => {
    for (const node of Array.from(parent.children)) {
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const title = clean(node.textContent);
        if (title) { flush(); cur = { title, points: [] }; }
      } else if (tag === 'p') {
        image(node);
        sentencesOf(clean(node.textContent)).forEach((text) => add({ text, kind: 'text' }));
      } else if (tag === 'ul' || tag === 'ol') {
        let n = 0;
        Array.from(node.querySelectorAll(':scope > li')).forEach((li) => {
          n += 1;
          add({ text: clean(li.textContent), kind: tag === 'ol' ? 'step' : 'bullet', n });
        });
      } else if (tag === 'table') {
        Array.from(node.querySelectorAll('tr')).forEach((tr) => {
          const cells = Array.from(tr.children);
          if (cells.length > 0 && cells.every((c) => c.tagName.toLowerCase() === 'th')) return; // header row
          add({ text: cells.map((c) => clean(c.textContent)).filter(Boolean).join(' — '), kind: 'bullet' });
        });
      } else if (node.hasAttribute('data-callout')) {
        const kind = node.getAttribute('data-callout') as PointKind;
        add({ text: clean(node.textContent), kind: BOX_KINDS.includes(kind) ? kind : node.hasAttribute('data-look') ? 'text' : 'tip' });
      } else if (tag === 'img') {
        image(node);
      } else if (!['script', 'style', 'svg', 'audio', 'video', 'iframe'].includes(tag)) {
        walk(node);
      }
    }
  };
  walk(doc.body);
  flush();
  return slides;
}

const SPOKEN_LABEL: Partial<Record<PointKind, string>> = {
  tip: 'Tip.', important: 'Important.', remember: 'Remember.', example: 'Example.', key: 'Key point.', goal: 'Goal.', fact: 'Did you know?',
};

/** What is read aloud for a point. The small labels are English, so they are used only for English text. */
export function spokenText(p: SlidePoint, english: boolean): string {
  const label = english ? SPOKEN_LABEL[p.kind] : undefined;
  return label ? `${label} ${p.text}` : p.text;
}
