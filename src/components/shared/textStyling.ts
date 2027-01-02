// Looks shared by every writing box in the app: glitter text / highlight, page colour, page border and callout boxes.
// Everything is saved inside the content itself. Each look also carries a plain inline style, so print, PDF and e-mail show a
// readable solid colour even where the moving shine (in index.css, screens only) does not reach.

import { Extension, Node, mergeAttributes } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';

export const GOLD = '#D4AF37'; // metallic gold (not the bright yellow #FFD700 used before)
/** The metal shine for swatches; saved highlights get the same from index.css. */
export const GOLD_SHINE = 'linear-gradient(135deg, #B8892B 0%, #E2C25A 30%, #F6E6A8 48%, #D4AF37 68%, #A87B20 100%)';

export const GLITTERS = [
  { id: 'gold', label: 'Gold', solid: '#A16207', soft: '#D4AF37' },
  { id: 'silver', label: 'Silver', solid: '#475569', soft: '#E2E8F0' },
  { id: 'rose', label: 'Rose', solid: '#BE185D', soft: '#FBCFE8' },
  { id: 'emerald', label: 'Emerald', solid: '#047857', soft: '#A7F3D0' },
  { id: 'blue', label: 'Blue', solid: '#1D4ED8', soft: '#BFDBFE' },
  { id: 'rainbow', label: 'Rainbow', solid: '#7C3AED', soft: '#E9D5FF' },
] as const;

const glitterOf = (id: unknown) => GLITTERS.find((g) => g.id === id) ?? null;

/** Glitter lettering: an extra setting on the same mark that already holds colour, font and size. */
export const GlitterText = Extension.create({
  name: 'glitterText',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          glitter: {
            default: null,
            parseHTML: (el: HTMLElement) => glitterOf(el.getAttribute('data-glitter'))?.id ?? null,
            renderHTML: (attrs: Record<string, unknown>) => {
              const g = glitterOf(attrs.glitter);
              return g ? { 'data-glitter': g.id, style: `color:${g.solid};font-weight:700` } : {};
            },
          },
        },
      },
    ];
  },
});

export const GlitterHighlight = Highlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      glitter: {
        default: null,
        parseHTML: (el: HTMLElement) => glitterOf(el.getAttribute('data-glitter-mark'))?.id ?? null,
        renderHTML: (attrs: Record<string, unknown>) => {
          const g = glitterOf(attrs.glitter);
          return g ? { 'data-glitter-mark': g.id, style: `background-color:${g.soft};color:#0F172A` } : {};
        },
      },
    };
  },
});

// ── Callout boxes ────────────────────────────────────────────────────────────
export const CALLOUTS = [
  { id: 'tip', label: '💡 Tip', border: '#059669', fill: '#ECFDF5' },
  { id: 'important', label: '❗ Important', border: '#DC2626', fill: '#FEF2F2' },
  { id: 'remember', label: '📌 Remember', border: '#D97706', fill: '#FFFBEB' },
  { id: 'example', label: '📝 Example', border: '#2563EB', fill: '#EFF6FF' },
  { id: 'key', label: '🔑 Key point', border: '#CA8A04', fill: '#FEF9C3' },
  { id: 'goal', label: '🎯 Goal', border: '#4F46E5', fill: '#EEF2FF' },
  { id: 'fact', label: '✨ Did you know?', border: '#0D9488', fill: '#F0FDFA' },
  { id: 'quote', label: '💬 Quote', border: '#7C3AED', fill: '#F5F3FF' },
] as const;

export const calloutStyle = (id: unknown) => {
  const c = CALLOUTS.find((x) => x.id === id) ?? CALLOUTS[0];
  return `border-left:5px solid ${c.border};background-color:${c.fill};color:#1E293B;border-radius:10px;padding:8px 14px;margin:10px 0`;
};

/** The designs a box can have. 'side' is how the app's own boxes look. */
export type BoxLook = 'side' | 'card' | 'solid' | 'band';
export const BOX_LOOKS: [BoxLook, string][] = [['side', 'Line on the side'], ['card', 'Card with a border'], ['solid', 'Full colour'], ['band', 'Colour heading']];

const HEX = /^#[0-9a-f]{6}$/i;
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The colour mixed with white, for the soft inside of a box. */
export const tint = (hex: string, white = 0.91) => `#${channels(hex).map((c) => Math.round(c + (255 - c) * white).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const inkOn = (hex: string) => { const [r, g, b] = channels(hex); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0F172A' : '#FFFFFF'; };

export function customBoxStyle(look: unknown, color: unknown): string {
  const c = HEX.test(String(color)) ? String(color) : '#1E3A8A';
  const vars = `--bx:${c};--bx-ink:${inkOn(c)};`;
  if (look === 'card') return `${vars}border:2px solid ${c};background-color:#FFFFFF;color:#1E293B;border-radius:14px;padding:12px 16px;margin:12px 0;box-shadow:0 6px 16px rgba(15,23,42,0.10)`;
  if (look === 'solid') return `${vars}background-color:${c};color:${inkOn(c)};border-radius:14px;padding:14px 18px;margin:12px 0`;
  if (look === 'band') return `${vars}border:1px solid ${c};background-color:${tint(c)};color:#1E293B;border-radius:12px;padding:10px 16px;margin:12px 0;overflow:hidden`;
  return `${vars}border-left:5px solid ${c};background-color:${tint(c)};color:#1E293B;border-radius:10px;padding:8px 14px;margin:10px 0`;
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    const own = (name: string) => ({ default: null, parseHTML: (el: HTMLElement) => el.getAttribute(name), renderHTML: () => ({}) });
    // title, look and color are set only for boxes the owner added or changed, and for the ready blocks
    return { kind: { default: 'tip', parseHTML: (el: HTMLElement) => el.getAttribute('data-callout'), renderHTML: () => ({}) }, title: own('data-title'), look: own('data-look'), color: own('data-color') };
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const { kind, title, look, color } = node.attrs;
    const extra = look
      ? { 'data-look': look, 'data-color': color, ...(title ? { 'data-title': title } : {}), style: customBoxStyle(look, color) }
      : { style: calloutStyle(kind) };
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': kind, ...extra }), 0];
  },
});

// ── Page colour and page border ──────────────────────────────────────────────
export interface PageLook { color: string; border: string; borderColor: string; theme: string }
export const NO_PAGE: PageLook = { color: '', border: 'none', borderColor: '', theme: '' };

/** Ready lesson themes: one colour for headings, table tops, boxes and bullets. The writer may also pick their own. */
export const THEMES: [color: string, name: string][] = [
  ['#1E3A8A', 'Navy & gold'], ['#2563EB', 'Royal blue'], ['#047857', 'Emerald'], ['#0F766E', 'Teal'],
  ['#9F1239', 'Maroon'], ['#6D28D9', 'Purple'], ['#C2410C', 'Orange'], ['#334155', 'Slate'],
];

export const PAGE_COLORS = ['#FFFBEB', '#FEF9C3', '#ECFDF5', '#EFF6FF', '#FDF2F8', '#F5F3FF', '#F1F5F9', '#0F172A'];
export const PAGE_BORDERS = [
  { id: 'none', label: 'None', css: '', color: '' },
  { id: 'thin', label: 'Thin', css: '1px solid', color: '#334155' },
  { id: 'bold', label: 'Bold', css: '3px solid', color: '#1E293B' },
  { id: 'double', label: 'Double', css: '6px double', color: '#1E293B' },
  { id: 'gold', label: 'Gold frame', css: '6px ridge', color: '#C9A227' },
  { id: 'dashed', label: 'Dashed', css: '2px dashed', color: '#4F46E5' },
] as const;

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

const hasPaper = (look: PageLook) => isColor(look.color) || look.border !== 'none';

export function hasPageLook(look: PageLook): boolean {
  return hasPaper(look) || isColor(look.theme);
}

/** The theme colour with its soft shade, the lettering on it and the line under headings. */
export function themeVars(color: string): Record<'--th' | '--th-soft' | '--th-ink' | '--th-line', string> {
  const c = isColor(color) ? color.toUpperCase() : THEMES[0][0];
  return { '--th': c, '--th-soft': tint(c), '--th-ink': inkOn(c), '--th-line': c === THEMES[0][0] ? '#D4AF37' : tint(c, 0.45) };
}

const isDark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 128;
};

/** The look as plain style values (the editor paints its writing area with the same ones the reader gets). */
export function pageStyle(look: PageLook): Record<string, string> {
  const out: Record<string, string> = isColor(look.theme) ? themeVars(look.theme) : {};
  if (!hasPaper(look)) return out;
  if (isColor(look.color)) {
    out.backgroundColor = look.color;
    out.color = isDark(look.color) ? '#F8FAFC' : '#0F172A'; // always set, so the words show on any surface
  }
  const b = PAGE_BORDERS.find((x) => x.id === look.border);
  if (b && b.css) out.border = `${b.css} ${isColor(look.borderColor) ? look.borderColor : b.color}`;
  out.borderRadius = '12px';
  out.padding = '14px 16px';
  return out;
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Wraps the written content in its page. Nothing is added to empty content or when there is no page look. */
export function joinPage(inner: string, look: PageLook): string {
  if (!hasPageLook(look) || inner === '' || inner === '<p></p>') return inner;
  const style = Object.entries(pageStyle(look)).map(([k, v]) => `${kebab(k)}:${v}`).join(';');
  const color = isColor(look.color) ? look.color : '';
  const borderColor = isColor(look.borderColor) ? look.borderColor : '';
  const theme = isColor(look.theme) ? ` data-page-theme="${look.theme}"` : '';
  return `<div data-page="1" data-page-color="${color}" data-page-border="${look.border}" data-page-bcolor="${borderColor}"${theme} style="${style}">${inner}</div>`;
}

export function splitPage(html: string): { inner: string; look: PageLook } {
  if (!html || !html.trimStart().startsWith('<div data-page=')) return { inner: html, look: NO_PAGE };
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const page = body.firstElementChild as HTMLElement | null;
  if (!page || !page.hasAttribute('data-page') || body.children.length !== 1) return { inner: html, look: NO_PAGE };
  return {
    inner: page.innerHTML,
    look: {
      color: page.getAttribute('data-page-color') ?? '',
      border: page.getAttribute('data-page-border') || 'none',
      borderColor: page.getAttribute('data-page-bcolor') ?? '',
      theme: page.getAttribute('data-page-theme') ?? '',
    },
  };
}
