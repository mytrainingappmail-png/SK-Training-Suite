// "Improve writing" for a whole page or section without losing its design. Each paragraph / heading / cell line is sent on its
// own, with its bold, colour etc. written as numbered tags. Only the words inside those lines are replaced, so headings, tables,
// lists and boxes stay exactly as they were.

import type { Mark, Node as PMNode, Schema } from '@tiptap/pm/model';

export interface Block {
  pos: number;
  node: PMNode;
  /** The line with its formatting written as ⟦1⟧…⟦/1⟧ and pictures / formulas / line breaks as ⟦x1/⟧. */
  text: string;
  marks: (readonly Mark[])[];
  atoms: PMNode[];
}

export function encodeBlock(node: PMNode): Pick<Block, 'text' | 'marks' | 'atoms'> {
  const marks: (readonly Mark[])[] = [];
  const atoms: PMNode[] = [];
  let text = '';
  let open = 0; // number of the formatting tag that is open
  const close = () => { if (open) { text += `⟦/${open}⟧`; open = 0; } };
  node.forEach((child) => {
    if (!child.isText) { close(); atoms.push(child); text += `⟦x${atoms.length}/⟧`; return; }
    if (!child.marks.length) { close(); text += child.text ?? ''; return; }
    const same = open && marks[open - 1].length === child.marks.length && child.marks.every((m, i) => m.eq(marks[open - 1][i]));
    if (!same) { close(); marks.push(child.marks); open = marks.length; text += `⟦${open}⟧`; }
    text += child.text ?? '';
  });
  close();
  return { text, marks, atoms };
}

/** The new content of a line, or null when the answer lost or broke a tag (the line is then left as it was). */
export function decodeBlock(schema: Schema, answer: string, block: Pick<Block, 'marks' | 'atoms'>): PMNode[] | null {
  const out: PMNode[] = [];
  const usedTags = new Set<number>();
  const usedAtoms = new Set<number>();
  let open = 0;
  for (const part of answer.split(/(⟦\/?x?\d+\/?⟧)/)) {
    if (!part) continue;
    const tag = part.match(/^⟦(\/?)(x?)(\d+)\/?⟧$/);
    if (!tag) {
      if (/[⟦⟧]/.test(part)) return null;
      out.push(schema.text(part, open ? block.marks[open - 1] : undefined));
      continue;
    }
    const [, closing, atom, digits] = tag;
    const n = Number(digits);
    if (atom) {
      if (!block.atoms[n - 1] || usedAtoms.has(n)) return null;
      usedAtoms.add(n);
      out.push(block.atoms[n - 1]);
    } else if (closing) {
      if (open !== n) return null;
      open = 0;
    } else {
      if (open || !block.marks[n - 1]) return null;
      open = n;
      usedTags.add(n);
    }
  }
  if (open || usedTags.size !== block.marks.length || usedAtoms.size !== block.atoms.length) return null;
  return out.length ? out : null;
}

/** Every line with words in it that the range touches. */
export function collectBlocks(doc: PMNode, from: number, to: number): Block[] {
  const blocks: Block[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name !== 'codeBlock' && /\p{L}/u.test(node.textContent)) blocks.push({ pos, node, ...encodeBlock(node) });
    return false;
  });
  return blocks;
}

/** Small enough groups for one request each. */
export function groupBlocks(blocks: Block[], maxChars = 3500, maxLines = 40): Block[][] {
  const groups: Block[][] = [];
  let size = 0;
  for (const b of blocks) {
    const last = groups[groups.length - 1];
    if (!last || last.length >= maxLines || size + b.text.length > maxChars) { groups.push([b]); size = b.text.length; }
    else { last.push(b); size += b.text.length; }
  }
  return groups;
}
