// Maths formulas (the kind AI tools and textbooks write: fractions, powers, brackets...). A formula is stored in the saved content as a tiny
// marker - <span data-math data-latex="...">  - and is drawn with KaTeX when it is shown (in the editor and in every reader),
// so the saved text stays small and AI translation never touches the formula itself.

import katex from "katex";
import "../styles/katex-lite.css";

export function renderLatex(latex: string, display: boolean): string {
  try {
    return katex.renderToString(latex, { displayMode: display, throwOnError: false, output: "html", strict: "ignore", trust: false, maxExpand: 500 });
  } catch {
    return "";
  }
}

/** Replaces every formula marker in a piece of (already sanitised) HTML with the drawn formula. */
export function renderMathMarkers(html: string): string {
  if (!html.includes("data-math")) return html;
  const box = document.createElement("div");
  box.innerHTML = html;
  box.querySelectorAll<HTMLElement>("span[data-math]").forEach((el) => {
    const latex = el.getAttribute("data-latex") ?? "";
    const display = el.getAttribute("data-display") === "1";
    el.innerHTML = renderLatex(latex, display);
    el.setAttribute("aria-label", latex);
    el.setAttribute("role", "math");
    el.style.display = display ? "block" : "inline-block";
    if (display) { el.style.textAlign = "center"; el.style.margin = "0.75rem 0"; el.style.overflowX = "auto"; }
  });
  return box.innerHTML;
}

/** Pulls the formulas out of a pasted piece of text: \( ... \), \[ ... \], $$ ... $$, or a bare LaTeX line. */
export type TextPiece = { kind: "text"; text: string } | { kind: "math"; latex: string; display: boolean };

const BARE_LATEX = /\\(frac|left|right|text|times|sqrt|cdot|approx|sum|div|pm|le|ge|neq|geq|leq|%)\b|\\%|\^\{|_\{/;

export function splitMathFromText(text: string): TextPiece[] | null {
  const pieces: TextPiece[] = [];
  const re = /\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) pieces.push({ kind: "text", text: text.slice(last, m.index) });
    const display = m[1] !== undefined || m[2] !== undefined;
    pieces.push({ kind: "math", latex: (m[1] ?? m[2] ?? m[3]).trim(), display });
    last = m.index + m[0].length;
  }
  if (pieces.length) {
    if (last < text.length) pieces.push({ kind: "text", text: text.slice(last) });
    return pieces;
  }
  // no brackets at all, but it is clearly one LaTeX formula (a "copy" sometimes gives just the code)
  const t = text.trim();
  if (t.length > 0 && t.length < 600 && !/\n\s*\n/.test(t) && BARE_LATEX.test(t) && /[=\\^_]/.test(t)) {
    return [{ kind: "math", latex: t, display: true }];
  }
  return null;
}

const decodeEntities = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&");
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Pasted FORMATTED text (e.g. from an AI chat: bold "Formula:" then \[ ... \] lines) carries the formulas as plain text between
 * \( \), \[ \] or $$ $$. This turns each of them into a formula marker, keeping all the other formatting of the pasted piece.
 */
export function convertMathInHtml(html: string): string {
  if (!/\\\[|\\\(|\$\$/.test(html)) return html;
  const re = /\\\[([\s\S]{1,1500}?)\\\]|\$\$([\s\S]{1,1500}?)\$\$|\\\(([\s\S]{1,1500}?)\\\)/g;
  return html.replace(re, (whole, a?: string, b?: string, c?: string) => {
    const raw = a ?? b ?? c ?? "";
    const latex = decodeEntities(raw.replace(/<br\s*\/?>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, "")).trim();
    if (!latex) return whole;
    const display = a !== undefined || b !== undefined;
    return `<span data-math="" data-latex="${escapeAttr(latex)}"${display ? ' data-display="1"' : ""}></span>`;
  });
}
