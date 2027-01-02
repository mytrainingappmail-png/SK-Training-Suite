// "Design this page": plain lines of writing are arranged into headings, lists, boxes, steps and tables.
// Only the ARRANGEMENT is decided (by the AI, or by the simple rules here) - the words themselves are never rewritten.
// The single exception: a mark that the new design draws itself ("- ", "1. ", "Step 2:", "Tip:") is taken off the front.

import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model';
import { buildLayout } from './diagramLayouts';

export const ROLES = ['title', 'heading', 'subheading', 'bullet', 'number', 'step', 'tip', 'important', 'remember', 'quote', 'row', 'text'] as const;
export type Role = (typeof ROLES)[number];

const BULLET = /^\s*[-–—•●▪◦*✓✔➤►]\s+/;
const NUMBER = /^\s*\d{1,2}[.)]\s+/;
const STEP = /^\s*step\s*\d{1,2}\s*[:.)–—-]?\s+/i;
const BOX = /^\s*(tip|important|remember)\s*[:–—-]\s*/i;
const QUOTE = /^\s*["“][^"“”]{8,}["”]\s*$/;
const ROW = /^\s*([^:\n]{2,40}?)\s*:\s+(?=\S)/;

const wordsIn = (s: string) => s.trim().split(/\s+/).length;
const short = (s: string) => s.trim().length <= 70 && wordsIn(s) <= 10;
const openEnded = (s: string) => !/[.?!;,…:।]\s*$/.test(s);

/** "Label: value" - where the label ends and where the value starts. */
export function rowParts(text: string): { labelStart: number; labelEnd: number; valueStart: number } | null {
  const m = ROW.exec(text);
  if (!m || wordsIn(m[1]) > 5 || /^https?$/i.test(m[1])) return null;
  const labelStart = text.indexOf(m[1]);
  return { labelStart, labelEnd: labelStart + m[1].length, valueStart: m[0].length };
}

/** How many letters at the front of the line the new design draws itself. */
export function markLength(role: Role, text: string): number {
  if (role === 'bullet') return BULLET.exec(text)?.[0].length ?? 0;
  if (role === 'number') return NUMBER.exec(text)?.[0].length ?? 0;
  if (role === 'step') return (STEP.exec(text) ?? NUMBER.exec(text))?.[0].length ?? 0;
  if (role === 'tip' || role === 'important' || role === 'remember') {
    const m = BOX.exec(text);
    return m && m[1].toLowerCase() === role ? m[0].length : 0; // "Note:" in a Tip box keeps its word
  }
  return 0;
}

/** The arrangement without AI. `null` = something that is not a line of writing (a table, a picture, a gap). */
export function rolesByRules(lines: (string | null)[]): Role[] {
  const roles: Role[] = lines.map(() => 'text');
  const first = lines.findIndex((l) => !!l);
  // speakers of a conversation ("Customer: ... / You: ... / Customer: ...") are not a table
  const labels = lines.map((l) => { const p = l ? rowParts(l) : null; return p ? l!.slice(p.labelStart, p.labelEnd).toLowerCase() : ''; });
  const repeated = new Set(labels.filter((l, i) => l && labels.indexOf(l) !== i));
  let listing = false; // short lines after "Something:" are points even without a dot in front

  lines.forEach((line, i) => {
    if (!line) { listing = false; return; }
    const next = lines.slice(i + 1).find((l) => !!l) ?? null;
    if (STEP.test(line)) roles[i] = 'step';
    else if (BOX.test(line)) roles[i] = BOX.exec(line)![1].toLowerCase() as Role;
    else if (BULLET.test(line)) roles[i] = 'bullet';
    else if (NUMBER.test(line)) roles[i] = short(line) && !!next && next.length > 90 && !NUMBER.test(next) ? 'subheading' : 'number';
    else if (QUOTE.test(line)) roles[i] = 'quote';
    else if (rowParts(line) && !repeated.has(labels[i])) roles[i] = 'row';
    else if (line.trim().endsWith(':') && short(line) && next) { roles[i] = 'subheading'; listing = true; return; }
    else if (listing && line.length <= 100 && !/[.?!।]\s*$/.test(line) && !rowParts(line)) { roles[i] = 'bullet'; return; }
    else if (i === first && next && short(line) && (openEnded(line) || line.trim().endsWith('?'))) roles[i] = 'title';
    else if (next && short(line) && openEnded(line) && !rowParts(line) && (next.length > 60 || BULLET.test(next) || NUMBER.test(next) || STEP.test(next) || !!rowParts(next) || next.trim().endsWith(':'))) roles[i] = 'heading';
    listing = false;
  });
  return roles;
}

/** An AI answer is only trusted where it makes sense for the line. */
export function checkRoles(lines: string[], answer: unknown[]): Role[] {
  return lines.map((line, i) => {
    const role = ROLES.find((r) => r === answer[i]) ?? 'text';
    if ((role === 'title' || role === 'heading' || role === 'subheading') && line.trim().length > 120) return 'text';
    if (role === 'row' && !rowParts(line)) return 'text';
    return role;
  });
}

// ── building the page ────────────────────────────────────────────────────────
export interface Piece {
  /** the words with their bold, colours, links…; null = `node` is kept exactly as it is */
  inline: Fragment | null;
  text: string | null;
  node?: PMNode;
  align?: string | null;
}

/** The words of a line, one letter for each place in it (a picture or formula inside counts as one). */
const textOf = (inline: Fragment) => { let s = ''; inline.forEach((n) => { s += n.isText ? n.text : '￼'; }); return s; };

/** The top blocks of the page cut into lines of writing (a line break inside a paragraph starts a new line). */
export function piecesOf(blocks: Fragment): Piece[] {
  const out: Piece[] = [];
  blocks.forEach((node) => {
    if (node.type.name !== 'paragraph') { out.push({ inline: null, text: null, node }); return; }
    let run: PMNode[] = [];
    let added = false;
    const flush = () => {
      const inline = Fragment.from(run);
      const text = textOf(inline);
      run = [];
      if (!text.trim()) return;
      out.push({ inline, text, align: node.attrs.textAlign as string | null });
      added = true;
    };
    node.forEach((child) => { if (child.type.name === 'hardBreak') flush(); else run.push(child); });
    flush();
    if (!added) out.push({ inline: null, text: null }); // an empty line: only separates
  });
  return out;
}

const STEPS_IN_DIAGRAM = { most: 12, letters: 70 };
const plainWords = (inline: Fragment) => { let plain = true; inline.forEach((n) => { if (!n.isText || n.marks.length) plain = false; }); return plain; };

export function buildDesign(schema: Schema, pieces: Piece[], roles: Role[]): PMNode[] {
  const { nodes } = schema;
  const out: PMNode[] = [];
  const cut = (p: Piece, from: number, to = p.inline!.size) => p.inline!.cut(from, to);
  const para = (inline: Fragment, align?: string | null) => nodes.paragraph.create(align ? { textAlign: align } : null, inline);
  const words = (p: Piece, role: Role) => cut(p, markLength(role, p.text!));
  const bold = (inline: Fragment) => {
    const mark = schema.marks.bold.create();
    const list: PMNode[] = [];
    inline.forEach((n) => list.push(n.isText ? n.mark(mark.addToSet(n.marks)) : n));
    return Fragment.from(list);
  };

  let i = 0;
  while (i < pieces.length) {
    const piece = pieces[i];
    if (!piece.inline) { if (piece.node) out.push(piece.node); i += 1; continue; }
    const role = roles[i];
    // lines of the same kind that follow each other are arranged together
    let end = i + 1;
    while (end < pieces.length && pieces[end].inline && roles[end] === role) end += 1;
    const group = pieces.slice(i, end);

    if (role === 'title' || role === 'heading' || role === 'subheading') {
      const [level, hs] = role === 'title' ? [1, 'band'] : role === 'heading' ? [2, 'underline'] : [3, 'side'];
      group.forEach((p) => out.push(nodes.heading.create({ level, hs, textAlign: p.align ?? null }, p.inline!)));
    } else if (role === 'bullet' || role === 'number' || (role === 'step' && !(group.length >= 2 && group.length <= STEPS_IN_DIAGRAM.most && group.every((p) => p.text!.length - markLength('step', p.text!) <= STEPS_IN_DIAGRAM.letters && plainWords(p.inline!))))) {
      const list = role === 'bullet' ? nodes.bulletList : nodes.orderedList;
      out.push(list.create(null, group.map((p) => nodes.listItem.create(null, para(words(p, role))))));
    } else if (role === 'step') {
      // short plain steps become a numbered picture of boxes; the words go into the boxes unchanged
      const { height, shapes } = buildLayout('numbered', group.length);
      let n = 0;
      out.push(schema.nodeFromJSON({
        type: 'diagram',
        attrs: { height, layout: 'numbered' },
        content: shapes.map(({ text, ...attrs }) => {
          const line = attrs.part === 'item' ? group[n++] : null;
          const say = line ? line.text!.slice(markLength('step', line.text!)).trim() : text;
          return { type: 'diagramShape', attrs, content: [{ type: 'paragraph', content: say ? [{ type: 'text', text: say }] : [] }] };
        }),
      }));
    } else if (role === 'tip' || role === 'important' || role === 'remember' || role === 'quote') {
      out.push(nodes.callout.create({ kind: role }, group.map((p) => para(words(p, role), p.align))));
    } else if (role === 'row' && group.length >= 2) {
      out.push(nodes.table.create({ tableStyle: 'bordered-grid' }, group.map((p) => {
        const at = rowParts(p.text!);
        const label = at ? cut(p, at.labelStart, at.labelEnd) : p.inline!;
        const value = at ? cut(p, at.valueStart) : Fragment.empty;
        return nodes.tableRow.create(null, [nodes.tableCell.create(null, para(bold(label))), nodes.tableCell.create(null, para(value))]);
      })));
    } else {
      group.forEach((p) => out.push(para(p.inline!, p.align)));
    }
    i = end;
  }
  return out;
}

/** True when the arrangement would change something. */
export const changesSomething = (pieces: Piece[], roles: Role[]) =>
  pieces.some((p, i) => p.inline && roles[i] !== 'text' && !(roles[i] === 'row' && roles[i - 1] !== 'row' && roles[i + 1] !== 'row'));
