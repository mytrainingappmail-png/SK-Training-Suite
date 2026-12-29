import { describe, expect, it } from 'vitest';
import { SHAPE_KINDS, inkFor, kindFromLabel } from '../../components/shared/diagramData';
import { DIAGRAM_LAYOUTS, boxesFor, buildLayout } from '../../components/shared/diagramLayouts';
import { toggleEffect } from '../../components/shared/pictureEffects';
import { fitShape, textToShapeHtml } from '../../components/shared/shapeFit';
import { nextSize } from '../../components/shared/textSizeKeys';
import { customBoxStyle } from '../../components/shared/textStyling';
import { mergeBoxes, storedBox } from '../../services/platformTexts/boxStyleService';

describe('diagrams and picture effects', () => {
  const kinds = new Set(SHAPE_KINDS.map((k) => k.kind));
  /** every ready diagram with every number of boxes it offers, plain and with one very tall box */
  const all = DIAGRAM_LAYOUTS.flatMap((l) => Array.from({ length: l.max - l.min + 1 }, (_, i) => l.min + i).flatMap((n) => [
    { l, n, made: buildLayout(l.key, n), name: `${l.key} ${n}` },
    { l, n, made: buildLayout(l.key, n, [0, 40]), name: `${l.key} ${n} tall` },
  ]));

  it('keeps every ready diagram inside its own area, using known shapes', () => {
    for (const { made, name } of all) {
      for (const s of made.shapes) {
        expect(kinds.has(s.kind), s.kind).toBe(true);
        // a tilted line or arrow covers less than its width, turned about its middle
        const half = (Math.abs(s.w * Math.cos(((s.turn ?? 0) * Math.PI) / 180)) + Math.abs(s.h * Math.sin(((s.turn ?? 0) * Math.PI) / 180))) / 2;
        expect(s.x + s.w / 2 - half, `${name} left`).toBeGreaterThanOrEqual(-0.2);
        expect(s.x + s.w / 2 + half, `${name} right`).toBeLessThanOrEqual(100.2);
        expect(s.y + (s.turn ? s.h / 2 : s.h), `${name} height`).toBeLessThanOrEqual(made.height);
      }
    }
  });

  it('draws the number of boxes asked for, none lying on another', () => {
    for (const { l, n, made, name } of all) {
      const boxes = made.shapes.filter((s) => s.part === 'item');
      expect(boxes.length, name).toBe(l.lead + n * l.per);
      expect(boxesFor(l, boxes.length), name).toBe(n);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
        const lies = a.x < b.x + b.w - 0.2 && b.x < a.x + a.w - 0.2 && a.y < b.y + b.h - 0.2 && b.y < a.y + a.h - 0.2;
        // the centre circle's empty corners may reach a point's box, its round edge does not
        if (!(l.key === 'hub' && i === 0)) expect(lies, `${name}: ${a.text} on ${b.text}`).toBe(false);
      }));
    }
  });

  it('keeps to the fewest and most boxes of a diagram', () => {
    expect(buildLayout('steps', 50).shapes.filter((s) => s.part === 'item')).toHaveLength(12);
    expect(buildLayout('cycle', 1).shapes.filter((s) => s.part === 'item')).toHaveLength(3);
  });

  it('matches the shape gallery names and keeps writing readable', () => {
    expect(kindFromLabel('Rounded Rectangle')).toBe('round');
    expect(kindFromLabel('Star')).toBe('star');
    expect(inkFor('rect', '#1E3A8A')).toBe('#FFFFFF');
    expect(inkFor('note', '#FDE047')).toBe('#0F172A');
  });

  it('adds effects from different families and swaps within one', () => {
    expect(toggleEffect(null, 'shadow')).toBe('shadow');
    expect(toggleEffect('shadow frame', 'glow')).toBe('frame glow');
    expect(toggleEffect('bw', 'bw')).toBeNull();
  });
});

describe('writing inside a shape', () => {
  it('keeps lines, bullets and numbers of copied words', () => {
    expect(textToShapeHtml('Just one line')).toBe('Just one line');
    expect(textToShapeHtml('Profiles:\n1. A young couple\n2. A family\n\n• Ask <why>')).toBe('<p>Profiles:</p><ol><li><p>A young couple</p></li><li><p>A family</p></li></ol><ul><li><p>Ask &lt;why&gt;</p></li></ul>');
    expect(textToShapeHtml('3) Third\n4) Fourth')).toBe('<ol start="3"><li><p>Third</p></li><li><p>Fourth</p></li></ol>');
  });

  it('shrinks the letters first, then makes the shape taller', () => {
    const grows = (lines: number) => (size: number) => lines * size * 1.2;
    expect(fitShape('rect', 14, 0, grows(3))).toEqual({ size: 2.6, height: 14 });
    const smaller = fitShape('rect', 14, 0, grows(5));
    expect(smaller.height).toBe(14);
    expect(smaller.size).toBeLessThan(2.6);
    const taller = fitShape('rect', 14, 0, grows(12));
    expect(taller.size).toBe(2.2);
    expect(taller.height).toBeGreaterThan(14);
  });

  it('keeps a size the writer chose, and does not shrink for words with a fixed size', () => {
    expect(fitShape('rect', 10, 4, () => 20)).toEqual({ size: 4, height: 21.8 });
    expect(fitShape('rect', 10, 0, () => 20).size).toBe(2.6);
  });

  it('steps through letter sizes', () => {
    expect([nextSize(16, 1), nextSize(16, -1), nextSize(72, 1), nextSize(10, -1)]).toEqual([18, 14, 72, 10]);
  });
});

describe('the Box menu', () => {
  it('lays the owner changes over the app boxes', () => {
    const plain = mergeBoxes([]);
    expect(plain.length).toBe(8);
    expect(plain.every((b) => !b.custom && !b.hidden)).toBe(true);
    const boxes = mergeBoxes([
      { key: 'box_tip', value: '{"off":1}' },
      { key: 'box_goal', value: '{"n":"🎯 Target","s":"band","c":"#DC2626"}' },
      { key: 'box_my-1', value: '{"n":"🏆 Winning line","s":"solid","c":"not-a-colour"}' },
      { key: 'box_broken', value: 'x' },
    ]);
    expect(boxes.find((b) => b.id === 'tip')).toMatchObject({ hidden: true, custom: false });
    expect(boxes.find((b) => b.id === 'goal')).toMatchObject({ label: '🎯 Target', look: 'band', color: '#DC2626', custom: true });
    expect(boxes.find((b) => b.id === 'my-1')).toMatchObject({ look: 'solid', color: '#1E3A8A', builtin: false });
    expect(boxes.length).toBe(9);
    expect(storedBox(boxes.find((b) => b.id === 'goal')!).length).toBeLessThanOrEqual(200);
  });

  it('draws a box that stays readable on any colour', () => {
    expect(customBoxStyle('solid', '#1E3A8A')).toContain('color:#FFFFFF');
    expect(customBoxStyle('solid', '#FDE68A')).toContain('color:#0F172A');
    expect(customBoxStyle('card', 'red;x')).toContain('--bx:#1E3A8A');
  });
});
