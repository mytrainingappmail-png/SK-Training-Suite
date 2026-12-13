import { describe, expect, it } from 'vitest';
import { NO_PAGE, joinPage, pageStyle, splitPage } from '../../components/shared/textStyling';

const gold = { color: '#FFFBEB', border: 'gold', borderColor: '' };

describe('page colour and border', () => {
  it('adds nothing when there is no page look or nothing written', () => {
    expect(joinPage('<p>Hello</p>', NO_PAGE)).toBe('<p>Hello</p>');
    expect(joinPage('<p></p>', gold)).toBe('<p></p>');
  });

  it('wraps the content with a plain style every reader understands', () => {
    const html = joinPage('<p>Hello</p>', gold);
    expect(html).toContain('background-color:#FFFBEB');
    expect(html).toContain('border:6px ridge #C9A227');
    expect(html.endsWith('<p>Hello</p></div>')).toBe(true);
  });

  it('turns the words light on a dark page and dark on a light one', () => {
    expect(pageStyle({ ...NO_PAGE, color: '#0F172A' }).color).toBe('#F8FAFC');
    expect(pageStyle(gold).color).toBe('#0F172A');
  });

  it('ignores a colour that is not a colour', () => {
    expect(joinPage('<p>a</p>', { ...NO_PAGE, color: 'red;"><script>' })).toBe('<p>a</p>');
  });

  it('leaves content without a page as it is', () => {
    expect(splitPage('<p>a</p>')).toEqual({ inner: '<p>a</p>', look: NO_PAGE });
  });
});
