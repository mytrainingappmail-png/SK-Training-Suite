import { describe, expect, it } from 'vitest';
import { READY_DIAGRAMS, SHAPE_KINDS, inkFor, kindFromLabel } from '../../components/shared/diagramData';
import { toggleEffect } from '../../components/shared/pictureEffects';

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
