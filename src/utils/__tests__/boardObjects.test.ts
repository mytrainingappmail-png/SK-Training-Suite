import { describe, expect, it } from 'vitest';
import { contentBox, designMarkup, designObject, turned, wrapText } from '../../components/shared/boardObjects';

describe('drawing board design objects', () => {
  it('wraps writing to the width and keeps the line breaks typed', () => {
    expect(wrapText('call the client today\nthen visit', 0.2, 0.03)).toEqual(['call the', 'client', 'today', 'then visit']);
    expect(wrapText('abcdefghijklmno', 0.1, 0.03)).toEqual(['abcde', 'fghij', 'klmno']);
  });

  it('turns tape upright and back around its middle', () => {
    const tape = designObject('tape', 0.5, 0.3, 't');
    const up = { ...tape, ...turned(tape) };
    expect(up.y2 - up.y1).toBeCloseTo(0.3);
    expect(up.x2 - up.x1).toBeCloseTo(0.06);
    expect({ ...up, ...turned(up) }.x1).toBeCloseTo(tape.x1);
  });

  it('never lets typed words become markup', () => {
    const note = { ...designObject('note', 0.5, 0.3, 'n'), text: '<script>' };
    expect(designMarkup(note)).toContain('&lt;script&gt;');
  });

  it('trims a clear board to what is on it, inside the board', () => {
    const box = contentBox([{ x: 0.4, y: 0.2, w: 0.2, h: 0.1 }], 0.6);
    expect(box.x).toBeCloseTo(0.388);
    expect(box.w).toBeCloseTo(0.224);
  });
});
