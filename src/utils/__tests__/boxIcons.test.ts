import { describe, expect, it } from 'vitest';
import { BOX_ICONS, splitIcon, withIcon } from '../../components/shared/boxIcons';
import { isDoubleTap } from '../../components/shared/useDoubleClickTools';

describe('box icons', () => {
  it('reads and changes the icon in front of a name', () => {
    expect(splitIcon('🏆 Winning line')).toEqual({ icon: '🏆', name: 'Winning line' });
    expect(withIcon('🏆 Winning line', '🛡️')).toBe('🛡️ Winning line');
    expect(withIcon('Winning line', '1️⃣')).toBe('1️⃣ Winning line');
    expect(withIcon('1️⃣ Winning line', '')).toBe('Winning line');
    expect(splitIcon('3 steps to close')).toEqual({ icon: '', name: '3 steps to close' });
  });
  it('can take every offered icon off again', () => {
    BOX_ICONS.forEach(([, icons]) => icons.forEach((icon) => expect(splitIcon(`${icon} Name`), icon).toEqual({ icon, name: 'Name' })));
  });
});

describe('double click for the editing bar', () => {
  const at = (el: string, t: number, x = 10) => ({ el, t, x, y: 10 });
  it('needs the same thing twice, quickly', () => {
    expect(isDoubleTap(at('a', 100), at('a', 400))).toBe(true);
    expect(isDoubleTap(at('a', 100), at('b', 200))).toBe(false);
    expect(isDoubleTap(at('a', 100), at('a', 900))).toBe(false);
    expect(isDoubleTap(at('a', 100), at('a', 200, 80))).toBe(false);
    expect(isDoubleTap(null, at('a', 100))).toBe(false);
  });
});
