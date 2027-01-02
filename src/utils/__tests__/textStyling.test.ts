import { describe, expect, it } from 'vitest';
import { NO_PAGE, joinPage, pageStyle, splitPage, themeVars } from '../../components/shared/textStyling';

const gold = { ...NO_PAGE, color: '#FFFBEB', border: 'gold' };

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

describe('lesson theme', () => {
  it('is kept with the page, without adding a page colour or border', () => {
    const html = joinPage('<h2>Hello</h2>', { ...NO_PAGE, theme: '#047857' });
    expect(html).toContain('data-page-theme="#047857"');
    expect(html).toContain('--th:#047857');
    expect(html).not.toContain('padding');
  });

  it('gives navy its gold line and ignores what is not a colour', () => {
    expect(themeVars('#1E3A8A')['--th-line']).toBe('#D4AF37');
    expect(joinPage('<p>a</p>', { ...NO_PAGE, theme: '"><script>' })).toBe('<p>a</p>');
  });
});
