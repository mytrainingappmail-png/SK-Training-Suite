import { describe, expect, it } from 'vitest';
import { renderLatex, splitMathFromText } from '../mathRender';

describe('formulas pasted as text', () => {
  it('finds \\( \\) inline and \\[ \\] block formulas inside normal text', () => {
    const p = splitMathFromText('The growth is \\(CAGR = x\\) for you.\n\\[ROI = \\frac{a}{b}\\]');
    expect(p).toEqual([
      { kind: 'text', text: 'The growth is ' },
      { kind: 'math', latex: 'CAGR = x', display: false },
      { kind: 'text', text: ' for you.\n' },
      { kind: 'math', latex: 'ROI = \\frac{a}{b}', display: true },
    ]);
  });

  it('finds $$ blocks', () => {
    expect(splitMathFromText('$$ a^{2} $$')).toEqual([{ kind: 'math', latex: 'a^{2}', display: true }]);
  });

  it('treats a lone LaTeX line as one big formula', () => {
    const p = splitMathFromText('CAGR = \\left(\\frac{FV}{PV}\\right)^{1/n} - 1');
    expect(p).toEqual([{ kind: 'math', latex: 'CAGR = \\left(\\frac{FV}{PV}\\right)^{1/n} - 1', display: true }]);
  });

  it('leaves ordinary text, prices and short sentences alone', () => {
    expect(splitMathFromText('Price is $5 and $10 per sqft, 100% done.')).toBeNull();
    expect(splitMathFromText('Hello world')).toBeNull();
  });
});

describe('drawing a formula', () => {
  it('draws fractions with KaTeX and keeps the original code inside', () => {
    const html = renderLatex('\\frac{FV}{PV}', true);
    expect(html).toContain('katex');
    expect(html).toContain('mfrac');
  });
  it('never throws for broken code - it shows the error in red instead', () => {
    expect(renderLatex('\\frac{', false)).toContain('katex-error');
  });
});

import { convertMathInHtml } from '../mathRender';

describe('formulas inside pasted formatted text', () => {
  it('turns ChatGPT-style \\[ \\] lines into formula markers and keeps the bold text', () => {
    const html = '<p><strong>Formula:</strong></p><p>\\[ \\text{Appreciation \\%}= \\frac{\\text{Appreciation}}{\\text{Purchase Value}}\\times100 \\]</p>';
    const out = convertMathInHtml(html);
    expect(out).toContain('<strong>Formula:</strong>');
    expect(out).toContain('data-math=""');
    expect(out).toContain('data-display="1"');
    expect(out).toContain('data-latex="\\text{Appreciation \\%}= \\frac{\\text{Appreciation}}{\\text{Purchase Value}}\\times100"');
    expect(out).not.toContain('\\[');
  });
  it('handles a formula split over several paragraphs and html entities', () => {
    const out = convertMathInHtml('<p>\\[</p><p>a &lt; b &amp; c</p><p>\\]</p>');
    expect(out).toContain('data-latex="a &lt; b &amp; c"');
  });
  it('leaves ordinary text alone', () => {
    const html = '<p>Price is $5 and 100% done.</p>';
    expect(convertMathInHtml(html)).toBe(html);
  });
});
