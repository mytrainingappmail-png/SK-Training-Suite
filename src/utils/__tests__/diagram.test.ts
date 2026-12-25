import { describe, expect, it } from 'vitest';
import { READY_DIAGRAMS, SHAPE_KINDS, inkFor, kindFromLabel } from '../../components/shared/diagramData';
import { toggleEffect } from '../../components/shared/pictureEffects';
import { fitShape, textToShapeHtml } from '../../components/shared/shapeFit';
import { nextSize } from '../../components/shared/textSizeKeys';
import { customBoxStyle } from '../../components/shared/textStyling';
import { mergeBoxes, storedBox } from '../../services/platformTexts/boxStyleService';

describe('diagrams and picture effects', () => {
  it('keeps every ready diagram inside its own area, using known shapes', () => {
    const kinds = new Set(SHAPE_KINDS.map((k) => k.kind));
    for (const d of READY_DIAGRAMS) {
      for (const s of d.shapes) {
        expect(kinds.has(s.kind), s.kind).toBe(true);
        expect(s.x + s.w, `${d.key} width`).toBeLessThanOrEqual(100);
        expect(s.y + s.h, `${d.key} height`).toBeLessThanOrEqual(d.height);
      }
    }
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
