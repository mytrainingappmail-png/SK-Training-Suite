import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { collectBlocks, decodeBlock, groupBlocks } from '../../components/shared/aiBlocks';

const schema = getSchema([StarterKit]);
const bold = schema.marks.bold.create();
const doc = schema.node('doc', null, [
  schema.node('heading', { level: 2 }, [schema.text('sale script')]),
  schema.node('paragraph', null, [schema.text('call the '), schema.text('client', [bold]), schema.node('hardBreak'), schema.text('today')]),
  schema.node('paragraph'),
]);

describe('improving a whole page', () => {
  const blocks = collectBlocks(doc, 0, doc.content.size);

  it('takes the lines with words and writes formatting as tags', () => {
    expect(blocks.map((b) => b.text)).toEqual(['sale script', 'call the ⟦1⟧client⟦/1⟧⟦x1/⟧today']);
  });

  it('puts the formatting and line breaks back around the new words', () => {
    const nodes = decodeBlock(schema, 'Please call the ⟦1⟧customer⟦/1⟧⟦x1/⟧today.', blocks[1])!;
    expect(nodes.map((n) => [n.type.name, n.text ?? '', n.marks.map((m) => m.type.name).join()])).toEqual([
      ['text', 'Please call the ', ''], ['text', 'customer', 'bold'], ['hardBreak', '', ''], ['text', 'today.', ''],
    ]);
  });

  it('refuses an answer that lost a tag, so the line stays as it was', () => {
    expect(decodeBlock(schema, 'Call the customer today.', blocks[1])).toBeNull();
    expect(decodeBlock(schema, 'Call ⟦1⟧the⟦x1/⟧ today', blocks[1])).toBeNull();
  });

  it('splits long pages into several requests', () => {
    expect(groupBlocks(blocks, 12).length).toBe(2);
    expect(groupBlocks(blocks).length).toBe(1);
  });
});
