import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { tableContent } from '../../components/shared/tableRemove';

const schema = getSchema([StarterKit, Table, TableRow, TableCell, TableHeader]);
const p = (text?: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
const cell = (...content: object[]) => ({ type: 'tableCell', content });
const row = (...content: object[]) => ({ type: 'tableRow', content });

describe('taking a table away but keeping what is in it', () => {
  it('keeps the writing box by box, row by row, and drops empty lines', () => {
    const table = schema.nodeFromJSON({ type: 'table', content: [row(cell(p('one')), cell(p('two'), p('three'))), row(cell(p()), cell(p('four')))] });
    expect(tableContent(table).map((n) => n.textContent)).toEqual(['one', 'two', 'three', 'four']);
  });

  it('gives nothing for a table of empty boxes', () => {
    const table = schema.nodeFromJSON({ type: 'table', content: [row(cell(p()), cell(p()))] });
    expect(tableContent(table)).toEqual([]);
  });
});
