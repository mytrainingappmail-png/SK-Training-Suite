// src/components/shared/RichTextEditor.tsx
//
// A real, professional WYSIWYG editor built on TipTap — the same
// underlying engine used by many production apps. Undo/Redo, table
// merge/split, colors, highlights, and bullets are all TipTap's own
// tested commands, not hand-rolled DOM manipulation — this is what
// fixes the fragility from the previous contentEditable-only version.

import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableView, type TableOptions } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { TextStyle, Color, FontFamily, FontSize } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import ImageExtension from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { PAGE_TEMPLATES } from './pageTemplates';
import ImproveWriting from './ImproveWriting';
import { BLOCK_CHOICES, PictureWordsPanel, StoryPanel, wrongRightHtml } from './ContentIdeas';
import ImproveFullText from './ImproveFullText';
import { usePlatformOwner } from './usePlatformOwner';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TextSelection } from '@tiptap/pm/state';
import { ResizableNodeView } from '@tiptap/core';
import { attachMoveGrip, nudgePicture, stretchableShape } from './imageDrag';
import { ColorPanel, PagePanel } from './StyleMenus';
import BoxMenu from './BoxMenu';
import type { BoxStyle } from '../../services/platformTexts/boxStyleService';
import { CALLOUTS, Callout, GOLD, GOLD_SHINE, GlitterHighlight, GlitterText, joinPage, pageStyle, splitPage, type PageLook } from './textStyling';
import { HeadingLook } from './headingLook';
import { HeadingMenu, ThemePanel } from './DesignMenus';
import AutoDesignDialog from './AutoDesignDialog';
import MyDesignsMenu from './MyDesignsMenu';
import PhonePreview from './PhonePreview';
import { blockRange } from './blockRange';
import { canJoinNextLine, joinNextLine, shapeIntoText, shapeOutOfText, textEndBefore } from './shapeInline';
import { removeTableKeepContent } from './tableRemove';
import { PICTURE_COLUMN_SIZES, columnPixels, fitTablePictures, hasPhoto, setColumnWidths, tableColumns } from './tableFit';
import { formatOver, parseOver, putOver } from './overTable';
import { InlinePicture, INLINE_PICTURE_SIZES, INLINE_PICTURE_LINES, cleanInlineEm, cleanInlineLine, cleanInlineWidth, cleanInlineFit } from './inlinePicture';
import { Fragment, Slice } from '@tiptap/pm/model';
import { MathNode } from './mathExtension';
import FormulaModal from './FormulaModal';
import RteLinksPanel from './RteLinksPanel';
import { splitMathFromText, convertMathInHtml } from '../../utils/mathRender';
import { flowCardsFromPaste } from './pasteCards';
import { ProgressBar } from './progressBar';
import ImageEditModal from './ImageEditModal';
import ImageAnnotator, { type Annotation } from './ImageAnnotator';
import ImageCropper from './ImageCropper';
import BackgroundRemover from './BackgroundRemover';
import { Diagram, DiagramShape, addShape, currentShape, arrangeDiagram, diagramBoxes, duplicateShape, insertDiagram, insertLayout, orderShape, removeDiagram, removeShape, setDrawingFrame, setShape, swapShape } from './diagramExtension';
import { cleanShapeHtml, textToShapeHtml } from './shapeFit';
import { TextSizeKeys, stepTextSize } from './textSizeKeys';
import { DIAGRAM_COLORS, SHAPE_KINDS, kindFromLabel, newShape } from './diagramData';
import { DIAGRAM_LAYOUTS, boxCount, diagramLayout } from './diagramLayouts';
import { SidePicture, PICTURE_MAX, PICTURE_MIN, addSidePicture, cleanPictureSize, currentSidePicture, removeSidePicture, setSidePicture, stepPictureHeight } from './sidePicture';
import { CELLS, alignWriting, placeInCells } from './alignWriting';
import { PICTURE_EFFECTS, toggleEffect } from './pictureEffects';
import FramePicker from './FramePicker';
import { hasTools, useDoubleClickTools } from './useDoubleClickTools';
import { withIcon } from './boxIcons';
import { EDGE_EFFECTS, cleanFrame, effectsBesideFrame } from './frames';
import { AudioClip } from './audioExtension';
import AudioStudio from './AudioStudio';
import { shrinkPicture } from '../../utils/imageAlpha';
import { lightPicture } from '../../utils/lightPicture';
import ContentWatermark, { noCopyProps, type WatermarkConfig } from './ContentWatermark';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  onImageUpload: (file: File) => Promise<string>;
  minHeight?: number;
  /** Change this when loading genuinely different content (e.g.
   * switching which project you're editing) so the editor knows to
   * reload — everyday typing never touches this. */
  resetKey?: string;
  /** Extra controls rendered at the end of this editor's own toolbar row
   * (after a divider), e.g. Scripts' platform-operator-only watermark
   * toggle — kept generic rather than a one-off "watermark" prop so any
   * future caller can do the same without editing this file again. */
  toolbarExtra?: React.ReactNode;
  /** Namespaces the local-only autosave draft (see the "Draft recovery" section below).
   * Optional — every existing caller keeps working with no changes; when omitted, the page
   * path + resetKey stand in, which is unique enough in practice. */
  storageKey?: string;
  /** Content-protection controls (watermark + disable copy/right-click) in the toolbar — pass
   * both `watermark`/`onWatermarkChange` to show them. The caller decides whether to offer
   * this at all (e.g. only when the current admin's company is_platform_operator), so
   * ordinary companies never see it. */
  watermark?: WatermarkConfig;
  onWatermarkChange?: (config: WatermarkConfig) => void;
  noCopy?: boolean;
  onNoCopyChange?: (value: boolean) => void;
  /** Lets a picture in the content be drawn on afterwards (arrows, circles, brackets, text…) and re-edited later.
   * Off by default — switched on only where it is wanted (Projects). */
  annotatable?: boolean;
}

// The picture node remembers its ORIGINAL picture and the drawn objects, so a drawn-on picture can be reopened and edited.
// It is also resizable by dragging its corner handles (Word / PowerPoint style) and can be made transparent. Size and
// transparency are saved on the picture itself (width / height attributes + an inline opacity style), so they show the same
// wherever the content is displayed. A shape (a drawn SVG) stretches freely; a photo keeps its proportions.
const isShapeSrc = (src: unknown) => typeof src === 'string' && src.startsWith('data:image/svg+xml');

/** CSS for "this far from the left", kept inside the page when the screen is narrower than where it was placed. */
const leftOffset = (x: unknown, width: unknown) => `max(0px, min(${Number(x)}%, calc(100% - ${Number(width) || 40}px)))`;

const AnnotatableImage = ImageExtension.extend({
  addNodeView() {
    return ({ node, getPos, HTMLAttributes, editor }) => {
      const el = document.createElement('img');
      el.draggable = false;
      Object.entries(HTMLAttributes).forEach(([key, value]) => {
        if (value == null || key === 'width' || key === 'height' || key === 'style') return;
        el.setAttribute(key, key === 'src' && isShapeSrc(value) ? stretchableShape(String(value)) : String(value));
      });
      let box: HTMLElement | null = null; // the resize wrapper; its flex row places the picture left / centre / right
      const applyLook = (n: typeof node) => {
        const op = Number(n.attrs.opacity);
        if (n.attrs.fx) el.setAttribute('data-fx', String(n.attrs.fx)); else el.removeAttribute('data-fx');
        if (n.attrs.frame) el.setAttribute('data-frame', String(n.attrs.frame)); else el.removeAttribute('data-frame');
        el.style.opacity = Number.isFinite(op) && op > 0 && op < 1 ? String(op) : '';
        el.style.width = n.attrs.width ? `${n.attrs.width}px` : '';
        el.style.height = n.attrs.height ? `${n.attrs.height}px` : '';
        if (!box) return;
        // text running beside the picture (picture left / right) - the look itself comes from CSS keyed on this attribute
        if (n.attrs.wrap === 'left' || n.attrs.wrap === 'right') box.setAttribute('data-wrap', n.attrs.wrap); else box.removeAttribute('data-wrap');
        box.style.justifyContent = n.attrs.align === 'center' ? 'center' : n.attrs.align === 'right' ? 'flex-end' : '';
        // free placement: space above, and distance from the left (never pushed off the page on a narrow screen)
        box.style.marginTop = n.attrs.gap ? `calc(0.5rem + ${n.attrs.gap}px)` : '';
        const wrap = box.querySelector('[data-resize-wrapper]') as HTMLElement | null;
        if (wrap) wrap.style.marginLeft = n.attrs.x ? leftOffset(n.attrs.x, n.attrs.width) : '';
      };
      applyLook(node);
      const lockRatio = !isShapeSrc(node.attrs.src);
      const view = new ResizableNodeView({
        element: el,
        editor,
        node,
        getPos,
        onResize: (width, height) => {
          el.style.width = `${width}px`;
          el.style.height = `${height}px`;
        },
        onCommit: (width, height) => {
          const pos = getPos();
          if (pos === undefined) return;
          const src = String(editor.state.doc.nodeAt(pos)?.attrs.src ?? node.attrs.src);
          editor.chain().setNodeSelection(pos).updateAttributes('image', isShapeSrc(src) ? { width, height, src: stretchableShape(src) } : { width, height }).run();
        },
        onUpdate: (updated) => {
          if (updated.type !== node.type) return false;
          const want = isShapeSrc(updated.attrs.src) ? stretchableShape(String(updated.attrs.src)) : String(updated.attrs.src);
          if (want !== el.getAttribute('src')) el.setAttribute('src', want);
          applyLook(updated);
          return true;
        },
        // corners and all four sides, like Word / PowerPoint
        options: { directions: ['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left'], min: { width: 12, height: 6 }, preserveAspectRatio: lockRatio },
      });
      const dom = view.dom;
      box = dom;
      attachMoveGrip((dom.querySelector('[data-resize-wrapper]') as HTMLElement | null) ?? dom, el, editor, getPos);
      applyLook(node);
      dom.style.visibility = 'hidden';
      dom.style.pointerEvents = 'none';
      el.onload = () => { dom.style.visibility = ''; dom.style.pointerEvents = ''; };
      return view;
    };
  },
  parseHTML() {
    return [{ tag: 'img[src]:not([data-inline])' }]; // pictures marked data-inline belong to the in-text picture
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      // text beside the picture: the picture floats left or right and the following lines run next to it
      wrap: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-wrap');
          return v === 'left' || v === 'right' ? v : null;
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.wrap === 'left' ? { 'data-wrap': 'left', style: 'float:left;margin:0.25rem 1rem 0.5rem 0;max-width:50%' }
            : attrs.wrap === 'right' ? { 'data-wrap': 'right', style: 'float:right;margin:0.25rem 0 0.5rem 1rem;max-width:50%' } : {},
      },
      opacity: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const v = parseFloat(el.style.opacity);
          return Number.isFinite(v) && v > 0 && v < 1 ? v : null;
        },
        renderHTML: (attrs: Record<string, unknown>) => (attrs.opacity ? { style: `opacity:${attrs.opacity}` } : {}),
      },
      // where the picture sits in the line: left (default), centre or right
      align: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const l = el.style.marginLeft;
          const r = el.style.marginRight;
          if (l === 'auto' && r === 'auto') return 'center';
          if (l === 'auto') return 'right';
          return null;
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.align === 'center' ? { style: 'display:block;margin-left:auto;margin-right:auto' }
            : attrs.align === 'right' ? { style: 'display:block;margin-left:auto;margin-right:0' } : {},
      },
      // free placement (set by dragging or the arrow keys): distance from the left as % of the page, and extra space above in pixels
      x: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const v = parseFloat(el.getAttribute('data-x') ?? '');
          return Number.isFinite(v) && v > 0 && v <= 100 ? v : null;
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.x ? { 'data-x': String(attrs.x), style: `display:block;margin-left:${leftOffset(attrs.x, attrs.width)}` } : {},
      },
      gap: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const v = parseInt(el.getAttribute('data-gap') ?? '', 10);
          return Number.isFinite(v) && v > 0 && v <= 1200 ? v : null;
        },
        renderHTML: (attrs: Record<string, unknown>) => (attrs.gap ? { 'data-gap': String(attrs.gap), style: `display:block;margin-top:${attrs.gap}px` } : {}),
      },
      // keep a resized picture in proportion when the column gets narrower (phones): the browser scales the height by the ratio
      height: {
        default: null,
        renderHTML: (attrs: Record<string, unknown>) => {
          const w = Number(attrs.width);
          const h = Number(attrs.height);
          if (!h) return {};
          return w ? { height: h, style: `height:auto;aspect-ratio:${w}/${h}` } : { height: h };
        },
      },
      // PowerPoint-style looks (shadow, frame, black & white…), kept as words on the picture and drawn by CSS
      fx: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-fx'),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.fx ? { 'data-fx': attrs.fx as string } : {}),
      },
      // a ready frame round the picture (frames.ts)
      frame: {
        default: null,
        parseHTML: (el: HTMLElement) => cleanFrame('picture', el.getAttribute('data-frame')),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.frame ? { 'data-frame': attrs.frame as string } : {}),
      },
      annot: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-annot'),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.annot ? { 'data-annot': attrs.annot as string } : {}),
      },
      orig: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-orig'),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.orig ? { 'data-orig': attrs.orig as string } : {}),
      },
    };
  },
});

// ── Draft recovery ───────────────────────────────────────────────────────────
// Nothing here ever reaches the server — it's purely a same-browser safety net against a
// crashed tab or an accidental close mid-edit, for every screen that uses this editor
// (Induction pages, course/project descriptions, About Us, legal documents, scripts...).
// A debounced copy of the HTML goes to localStorage while typing; on mount, if a saved
// draft differs from what the server actually returned, the person is offered it back
// (never applied silently — an old draft silently overwriting real content would be worse
// than the problem this solves). The draft is cleared once its editing session ends
// (resetKey changes) or the person explicitly discards it.
interface DraftRecord {
  html: string;
  savedAt: number;
}
const DRAFT_MAX_AGE_MS = 48 * 60 * 60 * 1000; // an autosave older than this is more likely stale than useful
const DRAFT_SAVE_DEBOUNCE_MS = 1500;

function draftStorageKey(key: string): string {
  return `rte-draft:${key}`;
}
function readDraft(key: string): DraftRecord | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftRecord;
    if (!parsed.html || Date.now() - parsed.savedAt > DRAFT_MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null; // private-browsing / storage disabled — draft recovery just quietly doesn't happen
  }
}
function writeDraft(key: string, html: string) {
  try {
    localStorage.setItem(draftStorageKey(key), JSON.stringify({ html, savedAt: Date.now() } satisfies DraftRecord));
  } catch {
    // storage full/disabled — same graceful no-op
  }
}
function clearDraft(key: string) {
  try {
    localStorage.removeItem(draftStorageKey(key));
  } catch {
    // ignore
  }
}

const FONT_FAMILIES = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Helvetica', 'Courier New', 'Trebuchet MS'];

const inShape = ($from: { depth: number; node: (d: number) => { type: { name: string } } }) => {
  for (let d = $from.depth; d > 1; d -= 1) if ($from.node(d).type.name === 'diagramShape') return true;
  return false;
};

const FONT_SIZES = [
  { label: 'Small',   value: '14px' },
  { label: 'Normal',  value: '16px' },
  { label: 'Medium',  value: '18px' },
  { label: 'Large',   value: '22px' },
  { label: 'X-Large', value: '28px' },
  { label: 'Huge',    value: '36px' },
];

// The little popup over selected words offers a short list; "Use my colour" gives any other.
const POPUP_TEXT_COLORS = ['#000000', '#475569', '#DC2626', '#C2410C', '#15803D', '#0F766E', '#1D4ED8', '#5B21B6', '#BE185D', '#7C2D12', '#FFFFFF', '#FDE68A', '#BAE6FD', '#BBF7D0'];
// Full text-colour menu: greys, then every hue from dark to light.
// Deep shades read clearly on a white page; white and the light shades at the end are for dark boxes and shapes.
const TEXT_PALETTE = [
  '#000000', '#0F172A', '#1E293B', '#334155', '#475569', '#64748B',
  '#450A0A', '#7F1D1D', '#991B1B', '#B91C1C', '#C81E1E', '#DC2626',
  '#431407', '#7C2D12', '#9A3412', '#C2410C', '#D4500A', '#EA580C',
  '#422006', '#713F12', '#854D0E', '#A16207', '#B45309', '#CA8A04',
  '#052E16', '#14532D', '#166534', '#15803D', '#047857', '#16A34A',
  '#042F2E', '#134E4A', '#115E59', '#0F766E', '#0E7490', '#0D9488',
  '#172554', '#1E3A8A', '#1E40AF', '#1D4ED8', '#0369A1', '#2563EB',
  '#1E1B4B', '#312E81', '#3730A3', '#4338CA', '#5B21B6', '#7C3AED',
  '#500724', '#831843', '#9D174D', '#BE185D', '#A21CAF', '#DB2777',
  '#FFFFFF', '#F1F5F9', '#E2E8F0', '#FEF3C7', '#FDE68A', '#FCD34D',
  '#DCFCE7', '#86EFAC', '#BAE6FD', '#BFDBFE', '#E9D5FF', '#FBCFE8',
];
// Highlighter colours: strong, saturated marker shades (dark text stays readable on all of them).
const HIGHLIGHT_COLORS = ['#FACC15', '#4ADE80', '#38BDF8', '#F472B6', '#FB923C', '#A78BFA'];
const CELL_COLORS = ['#FDE68A', '#BBF7D0', '#BFDBFE', '#FBCFE8', '#FED7AA', '#FFFFFF', '#F1F5F9', '#FEF9C3', '#1E3A8A'];
const SHAPE_COLORS = ['#1E293B', '#DC2626', '#D97706', '#059669', '#2563EB', '#7C3AED', '#DB2777', '#0F766E'];

// Word's "Insert > Shapes" gallery, reduced to the set actually useful in
// training content (diagrams, process flows, callouts) — each entry is an
// SVG body (viewBox is always "0 0 100 100" unless noted) with `{fill}`/
// `{stroke}` placeholders swapped for the picked color at insert time.
// Shapes are inserted as plain <img> (a data: SVG), reusing the editor's
// existing image pipeline — same drag/resize/max-width behavior as any
// uploaded picture, no new Tiptap node type needed.
const SHAPE_GROUPS: { label: string; shapes: { key: string; label: string; viewBox?: string; body: (c: string) => string }[] }[] = [
  {
    label: 'Lines & Arrows',
    shapes: [
      { key: 'line', label: 'Line', viewBox: '0 0 100 40', body: (c) => `<line x1="5" y1="20" x2="95" y2="20" stroke="${c}" stroke-width="4" stroke-linecap="round"/>` },
      { key: 'arrow-right', label: 'Arrow Right', viewBox: '0 0 100 60', body: (c) => `<polygon points="5,22 60,22 60,5 95,30 60,55 60,38 5,38" fill="${c}"/>` },
      { key: 'arrow-left', label: 'Arrow Left', viewBox: '0 0 100 60', body: (c) => `<polygon points="95,22 40,22 40,5 5,30 40,55 40,38 95,38" fill="${c}"/>` },
      { key: 'arrow-double', label: 'Double Arrow', viewBox: '0 0 100 40', body: (c) => `<polygon points="5,20 22,6 22,15 78,15 78,6 95,20 78,34 78,25 22,25 22,34" fill="${c}"/>` },
      { key: 'arrow-up', label: 'Arrow Up', viewBox: '0 0 60 100', body: (c) => `<polygon points="22,95 22,40 5,40 30,5 55,40 38,40 38,95" fill="${c}"/>` },
      { key: 'arrow-down', label: 'Arrow Down', viewBox: '0 0 60 100', body: (c) => `<polygon points="22,5 22,60 5,60 30,95 55,60 38,60 38,5" fill="${c}"/>` },
    ],
  },
  {
    label: 'Basic Shapes',
    shapes: [
      { key: 'rectangle', label: 'Rectangle', body: (c) => `<rect x="8" y="20" width="84" height="60" fill="${c}"/>` },
      { key: 'rounded-rect', label: 'Rounded Rectangle', body: (c) => `<rect x="8" y="20" width="84" height="60" rx="14" fill="${c}"/>` },
      { key: 'circle', label: 'Circle', body: (c) => `<circle cx="50" cy="50" r="42" fill="${c}"/>` },
      { key: 'triangle', label: 'Triangle', body: (c) => `<polygon points="50,8 94,88 6,88" fill="${c}"/>` },
      { key: 'diamond', label: 'Diamond', body: (c) => `<polygon points="50,4 96,50 50,96 4,50" fill="${c}"/>` },
      { key: 'pentagon', label: 'Pentagon', body: (c) => `<polygon points="50,4 96,38 78,92 22,92 4,38" fill="${c}"/>` },
      { key: 'hexagon', label: 'Hexagon', body: (c) => `<polygon points="26,5 74,5 96,50 74,95 26,95 4,50" fill="${c}"/>` },
      { key: 'star', label: 'Star', body: (c) => `<polygon points="50,4 61,37 96,37 68,58 79,92 50,71 21,92 32,58 4,37 39,37" fill="${c}"/>` },
      { key: 'plus', label: 'Plus', body: (c) => `<polygon points="38,4 62,4 62,38 96,38 96,62 62,62 62,96 38,96 38,62 4,62 4,38 38,38" fill="${c}"/>` },
    ],
  },
  {
    label: 'Callouts',
    shapes: [
      { key: 'speech-bubble', label: 'Speech Bubble', viewBox: '0 0 100 80', body: (c) => `<path d="M8,10 h84 a6,6 0 0 1 6,6 v38 a6,6 0 0 1 -6,6 h-52 l-16,16 v-16 h-16 a6,6 0 0 1 -6,-6 v-38 a6,6 0 0 1 6,-6 z" fill="${c}"/>` },
      { key: 'banner', label: 'Banner', viewBox: '0 0 100 60', body: (c) => `<polygon points="4,10 96,10 88,30 96,50 4,50 12,30" fill="${c}"/>` },
    ],
  },
];

// A bare <svg> with no width/height defaults to ~300x150 CSS px in every
// browser regardless of its viewBox — far too large for a diagram element
// dropped into running text. Deriving real pixel dimensions from the
// viewBox (capped at 160px on the longer side) makes it insert at a
// sensible size; the image extension's own max-width:100% still shrinks
// it further on a narrow column.
function shapeDataUri(body: string, viewBox: string): string {
  const [, , vbW, vbH] = viewBox.split(' ').map(Number);
  const scale = 160 / Math.max(vbW, vbH);
  const width = Math.round(vbW * scale);
  const height = Math.round(vbH * scale);
  const svg = `<svg preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">${body}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// The default TableCell extension has no concept of a background
// color — this extends it with one real attribute that reads/writes
// straight to the cell's own inline style, so it persists correctly
// in the saved HTML (and survives reload).
// Rows get an optional fixed height (set from the Table menu: Taller / Shorter / Auto); it is saved on the row itself
// so it shows the same wherever the content is displayed.
const TableRowWithHeight = TableRow.extend({
  addAttributes() {
    const parentAttrs = (this as { parent?: () => Record<string, unknown> }).parent?.() ?? {};
    return {
      ...parentAttrs,
      rowHeight: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const h = parseInt(element.style.height, 10);
          return Number.isFinite(h) && h > 0 ? h : null;
        },
        renderHTML: (attributes: Record<string, unknown>) => (attributes.rowHeight ? { style: `height: ${attributes.rowHeight}px` } : {}),
      },
    };
  },
});

// Content pasted from other apps sometimes carries colspan="undefined" / rowspan="NaN" or a broken colwidth. Left as it is,
// that makes the table's grid invalid and Add / Delete row, column and table silently do nothing — so every cell reads
// those attributes defensively and falls back to 1 / no width.
const spanAttribute = (name: 'colspan' | 'rowspan') => ({
  default: 1,
  parseHTML: (element: HTMLElement) => {
    const n = parseInt(element.getAttribute(name) ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  },
});

function cellAttributes(parentAttrs: Record<string, unknown>) {
  return {
    ...parentAttrs,
    colspan: spanAttribute('colspan'),
    rowspan: spanAttribute('rowspan'),
    colwidth: {
      default: null,
      parseHTML: (element: HTMLElement) => {
        const raw = element.getAttribute('colwidth');
        if (!raw) return null;
        const widths = raw.split(',').map((w) => parseInt(w, 10));
        return widths.every((w) => Number.isFinite(w) && w > 0) ? widths : null;
      },
    },
    // writing at the top, middle or bottom of the box
    valign: {
      default: null,
      parseHTML: (element: HTMLElement) => element.getAttribute('data-valign') || null,
      renderHTML: (attributes: Record<string, unknown>) =>
        ['top', 'middle', 'bottom'].includes(String(attributes.valign)) ? { 'data-valign': String(attributes.valign), style: `vertical-align: ${attributes.valign}` } : {},
    },
    backgroundColor: {
      default: null,
      parseHTML: (element: HTMLElement) => element.style.backgroundColor || null,
      renderHTML: (attributes: Record<string, unknown>) => {
        if (!attributes.backgroundColor) return {};
        return { style: `background-color: ${attributes.backgroundColor}` };
      },
    },
  };
}

const TableCellWithColor = TableCell.extend({
  addAttributes() {
    return cellAttributes((this as { parent?: () => Record<string, unknown> }).parent?.() ?? {});
  },
});

const TableHeaderWithColor = TableHeader.extend({
  addAttributes() {
    return cellAttributes((this as { parent?: () => Record<string, unknown> }).parent?.() ?? {});
  },
});

// One-click table designs (Word's "Table Design" ribbon, simplified to
// four presets). The chosen preset is stored as a real class on the
// <table> element itself — not an inline style — so it survives
// save/reload and, crucially, still renders correctly wherever the
// saved HTML is displayed later (Projects.tsx, course pages, etc.),
// not just inside this editor. The actual CSS for each class lives
// globally in src/index.css for exactly that reason.
const OUTLINE_COLORS = ['#0F172A', '#1E3A8A', '#DC2626', '#059669', '#D97706', '#FFFFFF'];

const TABLE_STYLES = [
  { value: 'plain',         label: 'Plain' },
  { value: 'striped',       label: 'Striped Rows' },
  { value: 'bold-header',   label: 'Bold Header' },
  { value: 'bordered-grid', label: 'Bordered Grid' },
  { value: 'flow', label: 'Flow box' },
  { value: 'funnel', label: 'Funnel' },
] as const;

// The resizable-table plugin this editor already relies on for
// column-drag-resize (prosemirror-tables' columnResizing) constructs its
// node view as `new View(node, cellMinWidth, view)` — no HTMLAttributes
// argument at all — so the stock TableView never applies our
// `class="rt-table-…"`, neither at construction nor (its `update()` only
// resyncs column widths) when a style is picked afterwards. Subclassing
// to set the class ourselves, from the node's own attrs rather than the
// HTMLAttributes TipTap normally threads through, fixes both cases.
class StyledTableView extends TableView {
  constructor(...args: ConstructorParameters<typeof TableView>) {
    super(...args);
    this.syncStyleClass(args[0]);
  }
  update(node: Parameters<InstanceType<typeof TableView>['update']>[0]) {
    const handled = super.update(node);
    if (handled) this.syncStyleClass(node);
    return handled;
  }
  private syncStyleClass(node: { attrs: Record<string, unknown> }) {
    const withoutStyleClasses = this.table.className.split(' ').filter((c) => c && !c.startsWith('rt-table-'));
    const tableStyle = node.attrs.tableStyle ?? 'plain';
    this.table.className = [...withoutStyleClasses, `rt-table-${tableStyle}`].join(' ');
  }
}

const TableWithStyle = Table.extend({
  addOptions() {
    return {
      ...(this.parent?.() ?? ({} as TableOptions)),
      View: StyledTableView,
    };
  },
  addAttributes() {
    const parentAttrs = (this as { parent?: () => Record<string, unknown> }).parent?.() ?? {};
    return {
      ...parentAttrs,
      tableStyle: {
        default: 'plain',
        parseHTML: (element: HTMLElement) => {
          const match = Array.from(element.classList).find((c) => c.startsWith('rt-table-'));
          return match ? match.replace('rt-table-', '') : 'plain';
        },
        renderHTML: (attributes: Record<string, unknown>) => ({
          class: `rt-table-${attributes.tableStyle ?? 'plain'}`,
        }),
      },
    };
  },
});

function IconBold({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3.75h6a3.375 3.375 0 0 1 0 6.75h-6v-6.75Zm0 6.75h6.75a3.375 3.375 0 0 1 0 6.75h-6.75V10.5Z" /></svg>);
}
function IconItalic({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.038-.502.08-.752.125M9.75 3.104a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19 14.5M14.25 3.104c.251.037.501.08.752.125M14.25 3.104M5 14.5v3.75A2.25 2.25 0 0 0 7.25 20.5h9.5A2.25 2.25 0 0 0 19 18.25V14.5M5 14.5h14" /></svg>);
}
function IconUnderline({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 3.75v6.75a6 6 0 0 0 12 0V3.75M4.5 20.25h15" /></svg>);
}
function IconStrike({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h16.5m-13.5-6h9a3 3 0 0 1 0 6M6.75 18h9a3 3 0 0 0 2.5-4.667" /></svg>);
}
function IconBulletList({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" /></svg>);
}
function IconNumberList({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8.242 5.992h12m-12 6.003H20.24m-12 5.999h12M4.117 7.495v-3.75H2.99m1.126 3.75H2.99m1.126 0h1.125M3.74 11.992H2.99v1.126h.75a1.125 1.125 0 0 1 0 2.25H2.99M4.117 19.245v-3.75H2.99v.94" /></svg>);
}
function IconImage({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3 20.25h18a1.5 1.5 0 0 0 1.5-1.5V5.25a1.5 1.5 0 0 0-1.5-1.5H3a1.5 1.5 0 0 0-1.5 1.5v13.5a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25a1.125 1.125 0 1 1-2.25 0 1.125 1.125 0 0 1 2.25 0Z" /></svg>);
}
function IconTable({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.5h16.5A.75.75 0 0 1 21 5.25v13.5a.75.75 0 0 1-.75.75H3.75a.75.75 0 0 1-.75-.75V5.25a.75.75 0 0 1 .75-.75Zm0 5.25h16.5m-16.5 5.25h16.5M9 4.5v15m6-15v15" /></svg>);
}
function IconShapes({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><circle cx="8" cy="8" r="4.25" /><path strokeLinejoin="round" d="M16.25 4.5h5v5h-5z" /><path strokeLinejoin="round" d="m14.5 20.5 4-8 4 8Z" /></svg>);
}
function IconAlignLeft({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h10.5m-10.5 5.25h16.5" /></svg>);
}
function IconAlignCenter({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M6.75 12h10.5M3.75 17.25h16.5" /></svg>);
}
function IconAlignRight({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M9.75 12h10.5m-16.5 5.25h16.5" /></svg>);
}
function IconAlignJustify({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5" /></svg>);
}
function IconUndo({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" /></svg>);
}
function IconRedo({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="m15 15 6-6m0 0-6-6m6 6H9a6 6 0 0 0 0 12h3" /></svg>);
}
function IconSpinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={`animate-spin ${className}`} fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4z" /></svg>);
}

/** The little formatting popup is for selected TEXT only - not over a selected picture, shape or formula (they have their own bar).
 * Kept outside the component on purpose: a new function on every render would make the popup re-register for ever. */
function showTextPopup({ editor, from, to }: { editor: { isActive: (name: string) => boolean; state: { selection: object } }; from: number; to: number }) {
  // a picture beside text that is picked is not selected writing
  if ((editor.state.selection as { node?: { type: { name: string } } }).node?.type.name === 'sidePicture') return false;
  return from !== to && !editor.isActive('image') && !editor.isActive('inlinePicture') && !editor.isActive('math');
}

function ToolbarButton({ onClick, title, active, disabled, children }: {
  onClick: () => void; title: string; active?: boolean; disabled?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg p-2 transition disabled:cursor-not-allowed disabled:opacity-30 ${
        active ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {children}
    </button>
  );
}

function RichTextEditor({ value, onChange, onImageUpload, minHeight = 300, resetKey, toolbarExtra, storageKey, watermark, onWatermarkChange, noCopy, onNoCopyChange, annotatable = false }: RichTextEditorProps) {
  const [annotating, setAnnotating] = useState<{ src: string; initial: Annotation[]; isNew?: boolean; select?: string; size?: { width: number; height: number } } | null>(null);
  const [cropping, setCropping] = useState<{ src: string } | null>(null);
  const [cuttingOut, setCuttingOut] = useState<{ src: string } | null>(null);
  // the editor is created once, so paste / drop reach the current upload function through this
  const addPicturesRef = useRef<(files: File[], at?: number) => void>(() => {});
  const [showProtectMenu, setShowProtectMenu] = useState(false);
  const showProtectControl = !!watermark && !!onWatermarkChange;
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  /** True when the picture being added is the small one that sits inside a line of text (not the big block picture). */
  const inlinePickRef = useRef(false);
  const sidePickRef = useRef(false); // the picture being picked goes beside the text
  const [wantedBoxes, setWantedBoxes] = useState(4); // how many boxes a ready diagram gets
  const [showTextColors, setShowTextColors] = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showTableMenu, setShowTableMenu] = useState(false);
  /** Where the right-click table menu is shown (screen position), or null when it is closed. */
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  /** Size shown while hovering the "Insert table" grid. */
  const [gridHover, setGridHover] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [showDesignMenu, setShowDesignMenu] = useState(false);
  const [showAudio, setShowAudio] = useState(false);
  const [shapeColor, setShapeColor] = useState(SHAPE_COLORS[0]);
  /** A new shape goes inside the line where the cursor is, or gets a line of its own. */
  // where a new shape goes; null = not chosen, so: over the table when the cursor is in one, else in the text line
  const [shapePlace, setShapePlace] = useState<'line' | 'own' | 'table' | null>(null);
  /** The Formula window: open for a new formula, or for editing the one at `pos`. */
  const [formulaDialog, setFormulaDialog] = useState<{ latex: string; display: boolean; pos: number | null } | null>(null);

  // Page path + resetKey is unique enough across this app's screens without every existing
  // caller needing to pass storageKey explicitly.
  const effectiveDraftKey = storageKey ?? `${typeof window !== 'undefined' ? window.location.pathname : ''}:${resetKey ?? 'default'}`;
  const [availableDraft, setAvailableDraft] = useState<DraftRecord | null>(null);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const draftSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [page, setPage] = useState<PageLook>(() => splitPage(value || '').look);
  const pageRef = useRef(page); // the editor's own callbacks are created once, so they read the page from here
  const [showPageMenu, setShowPageMenu] = useState(false);
  const [showCalloutMenu, setShowCalloutMenu] = useState(false);
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const isOwner = usePlatformOwner(); // templates, checklist and AI are offered to the platform owner only
  const [improving, setImproving] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [pictureWords, setPictureWords] = useState<string | null>(null);
  const [showFrames, setShowFrames] = useState(false); // the ready frames in the shape bar
  const [showBlocksMenu, setShowBlocksMenu] = useState(false);
  /** The range being improved line by line (a section or the whole page). */
  const [fullRange, setFullRange] = useState<{ from: number; to: number } | null>(null);
  const [popupPanel, setPopupPanel] = useState<'text' | 'highlight' | null>(null);
  /** Which of the design menus is open, the range being designed and the page shown in the phone view. */
  const [designTool, setDesignTool] = useState<'heading' | 'theme' | 'mine' | null>(null);
  const [designRange, setDesignRange] = useState<{ from: number; to: number } | null>(null);
  const [phoneHtml, setPhoneHtml] = useState<string | null>(null);
  const designMenuRef = useRef<HTMLDivElement>(null);
  // on a phone the menu opens below a tall toolbar: bring it into sight
  useEffect(() => { if (designTool) designMenuRef.current?.scrollIntoView({ block: 'nearest' }); }, [designTool]);

  const editor = useEditor({
    extensions: [
      // a click on a link while writing places the cursor; it does not open another window
      StarterKit.configure({ link: { openOnClick: false } }),
      Underline,
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      GlitterHighlight.configure({ multicolor: true }),
      GlitterText,
      Callout,
      HeadingLook,
      TaskList,
      TaskItem,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextSizeKeys,
      Placeholder.configure({ placeholder: 'Start writing…' }),
      InlinePicture,
      Diagram,
      DiagramShape,
      SidePicture,
      AudioClip,
      ProgressBar,
      AnnotatableImage.configure({ inline: false, allowBase64: true }), // shapes are small inline SVG pictures - without this they vanished when the page was reopened
      TableWithStyle.configure({ resizable: true }),
      TableRowWithHeight,
      TableHeaderWithColor,
      TableCellWithColor,
      CharacterCount,
      MathNode,
    ],
    content: splitPage(value || '').inner,
    onUpdate: ({ editor: e }) => {
      const html = joinPage(e.getHTML(), pageRef.current);
      onChange(html);
      // Debounced local-only autosave — never sent anywhere, just a same-browser safety net.
      if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
      draftSaveTimer.current = setTimeout(() => {
        writeDraft(effectiveDraftKey, html);
        setDraftSavedAt(Date.now());
      }, DRAFT_SAVE_DEBOUNCE_MS);
    },
    // Without this, TipTap v3 only re-renders the toolbar on content
    // changes, not on pure selection moves (clicking into a different
    // cell, moving the cursor) — so button active/disabled states and
    // the font dropdowns would show stale, one-step-behind values.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'rte-content focus:outline-none',
      },
      // double-click on a formula opens it for editing
      // (done in handleDOMEvents.dblclick below)
      // A formula copied from another page or document: normally it arrives as KaTeX HTML (read by the Formula node itself). When only text
      // arrives - "\( ... \)", "$$ ... $$", or a bare LaTeX line - turn those parts into real formulas here.
      // formatted paste (bold text + formulas as plain [ ] text): make the formulas real, keep the rest
      // (a ChatGPT "steps" card arrives as words only: its box and arrows are drawn again here)
      // inside a shape only the words and their lists come in: not the other page's colours, sizes or boxes
      transformPastedHTML: (html, view) => (inShape(view.state.selection.$from) ? cleanShapeHtml(html) : flowCardsFromPaste(convertMathInHtml(html))),
      // arrow keys move a selected picture / shape a little at a time
      handleKeyDown: (view, event) => nudgePicture(view, event),
      handlePaste: (view, event) => {
        const cd = event.clipboardData;
        if (!cd) return false;
        const html = cd.getData('text/html');
        // a copied picture or screenshot (not writing that happens to contain pictures) is uploaded like a chosen file
        const pictures = Array.from(cd.files).filter((f) => f.type.startsWith('image/'));
        const words = html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim() : cd.getData('text/plain').trim();
        if (pictures.length && !words) { addPicturesRef.current(pictures); return true; }
        // plain words copied into a shape keep their lines, bullets and numbers
        if (!html && inShape(view.state.selection.$from)) {
          const plain = cd.getData('text/plain');
          if (!plain.trim()) return false;
          view.pasteHTML(textToShapeHtml(plain));
          return true;
        }
        if (html && /class="[^"]*katex/.test(html)) return false;
        if (html && /<(table|ul|ol|li|h[1-6]|strong|b|em|img)\b/i.test(html)) return false; // real formatted content: leave it alone
        const pieces = splitMathFromText(cd.getData('text/plain'));
        if (!pieces) return false;
        const { schema } = view.state;
        const nodes = pieces.flatMap((p) => {
          if (p.kind === 'math') return [schema.nodes.math.create({ latex: p.latex, display: p.display })];
          return p.text.split('\n').flatMap((line, i) => [
            ...(i > 0 ? [schema.nodes.hardBreak.create()] : []),
            ...(line ? [schema.text(line)] : []),
          ]);
        });
        view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0)).scrollIntoView());
        return true;
      },
      // a picture file dragged in from the computer
      handleDrop: (view, event, _slice, moved) => {
        const pictures = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
        if (moved || !pictures.length) return false;
        event.preventDefault();
        addPicturesRef.current(pictures, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
      handleDOMEvents: {
        dblclick: (view, event) => {
          const el = (event.target as HTMLElement | null)?.closest('[data-math]');
          if (!el) return false;
          const at = view.posAtDOM(el, 0);
          const pos = view.state.doc.nodeAt(at)?.type.name === 'math' ? at : at - 1;
          const node = view.state.doc.nodeAt(pos);
          if (!node || node.type.name !== 'math') return false;
          setFormulaDialog({ latex: String(node.attrs.latex ?? ''), display: !!node.attrs.display, pos });
          return true;
        },
        // Right-click on a table cell: Word-style table menu instead of the browser's own.
        contextmenu: (view, event) => {
          const el = event.target as HTMLElement | null;
          if (!el || !el.closest('td, th')) return false;
          event.preventDefault();
          const sel = view.state.selection;
          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const insideSelection = hit ? hit.pos >= sel.from && hit.pos <= sel.to : false;
          // a right-click outside the current selection moves the cursor there first (a selected group of cells is kept)
          if (hit && !insideSelection) {
            try { view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos)))); } catch { /* keep selection */ }
          }
          setCtxMenu({ x: event.clientX, y: event.clientY });
          return true;
        },
      },
    },
  });

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  // After a column border has been dragged, only the dragged column has a stored width — the others just "share the rest".
  // Saving every column's on-screen width keeps the whole layout exactly as the author sees it, on any screen it is shown.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onUp = () => window.setTimeout(() => {
      const tr = editor.state.tr;
      let changed = false;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'table') return true;
        const first = node.firstChild;
        if (!first) return false;
        const cells: { attrs: Record<string, unknown> }[] = [];
        first.forEach((c) => cells.push(c));
        const withWidth = cells.filter((c) => c.attrs.colwidth).length;
        if (withWidth === 0 || withWidth === cells.length || cells.some((c) => ((c.attrs.colspan as number) || 1) > 1)) return false;
        const tableDom = editor.view.nodeDOM(pos) as HTMLElement | null;
        const firstRowCells = tableDom?.querySelector('tr')?.children;
        if (!firstRowCells || firstRowCells.length !== cells.length) return false;
        const px = Array.from(firstRowCells).map((c) => Math.max(40, Math.round(c.getBoundingClientRect().width)));
        node.forEach((row, rowOffset) => {
          let col = 0;
          let cellPos = pos + 1 + rowOffset + 1;
          row.forEach((cell) => {
            if (col < px.length && !cell.attrs.colwidth) {
              tr.setNodeMarkup(cellPos, undefined, { ...cell.attrs, colwidth: [px[col]] });
              changed = true;
            }
            col += (cell.attrs.colspan as number) || 1;
            cellPos += cell.nodeSize;
          });
        });
        return false;
      });
      if (changed) editor.view.dispatch(tr);
    }, 80);
    dom.addEventListener('mouseup', onUp);
    return () => dom.removeEventListener('mouseup', onUp);
  }, [editor]);

  // the bars of a picture, shape, formula or table open on a double click
  const toolsOpen = useDoubleClickTools(editor);

  // the colour panel of the little popup closes once the words are no longer selected
  useEffect(() => {
    if (!editor) return;
    const onSelect = () => { if (editor.state.selection.empty) { setPopupPanel(null); setImproving(false); } };
    editor.on('selectionUpdate', onSelect);
    return () => { editor.off('selectionUpdate', onSelect); };
  }, [editor]);

  // A fresh editing session (a new resetKey) — check whether a leftover draft from an
  // earlier crashed/closed session exists for THIS key and differs from what the server
  // actually gave us, and clear out anything left over from whatever session came before.
  useEffect(() => {
    setDraftDismissed(false);
    setDraftSavedAt(null);
    const found = readDraft(effectiveDraftKey);
    setAvailableDraft(found && found.html !== (value || '') ? found : null);
    return () => {
      if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
      clearDraft(effectiveDraftKey);
    };
    // Only re-run when we actually move to a different editing session, not on every
    // keystroke (value/effectiveDraftKey would otherwise fire this constantly).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  function handleRestoreDraft() {
    if (!editor || !availableDraft) return;
    const draft = splitPage(availableDraft.html);
    pageRef.current = draft.look;
    setPage(draft.look);
    editor.commands.setContent(draft.inner, { emitUpdate: true });
    setAvailableDraft(null);
  }
  function handleDiscardDraft() {
    clearDraft(effectiveDraftKey);
    setAvailableDraft(null);
    setDraftDismissed(true);
  }

  // Load different content only when resetKey changes (switching
  // which project is being edited) — never on every keystroke, which
  // is what breaks cursor position / undo history.
  useEffect(() => {
    if (editor && resetKey !== undefined) {
      const next = splitPage(value || '');
      pageRef.current = next.look;
      setPage(next.look);
      editor.commands.setContent(next.inner, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, editor]);

  function handleImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (!file) return;
    // Opens the resize/frame editor first — the raw picked file is never uploaded as-is.
    setPendingImageFile(file);
  }

  /** Every picture this editor stores goes up light (see utils/lightPicture). */
  const uploadPicture = async (file: File) => onImageUpload(await lightPicture(file));

  async function handleEditedImageConfirm(file: File) {
    setPendingImageFile(null);
    if (!editor) return;
    setUploadingImage(true);
    try {
      const url = await uploadPicture(file);
      if (sidePickRef.current) addSidePicture(editor, url);
      else if (inlinePickRef.current) editor.chain().focus().insertInlinePicture(url).run();
      else placePicture(url);
    } catch {
      // Upload failed — nothing inserted.
    } finally {
      setUploadingImage(false);
    }
  }

  /** A new big picture: on its own line, or - put into a table box - fitted to that box. */
  function placePicture(url: string) {
    if (!editor) return;
    if (editor.isActive('tableCell') || editor.isActive('tableHeader')) editor.chain().focus().insertContent({ type: 'inlinePicture', attrs: { src: url, fit: 'width' } }).run();
    else editor.chain().focus().setImage({ src: url }).run();
  }

  async function addPictures(files: File[], at?: number) {
    if (!editor) return;
    setUploadingImage(true);
    try {
      for (const file of files) {
        const light = await lightPicture(file, 1600);
        const url = await uploadPicture(light === file ? await shrinkPicture(file) : light);
        const chain = editor.chain().focus();
        if (at !== undefined) chain.setTextSelection(Math.min(at, editor.state.doc.content.size));
        chain.run();
        placePicture(url);
        // leave the cursor after the picture, so the next one (or typing) does not replace it
        const { selection, doc } = editor.state;
        if ('node' in selection) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(doc.resolve(selection.to), 1)));
        at = undefined;
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'The picture could not be added.');
    } finally {
      setUploadingImage(false);
    }
  }
  useEffect(() => { addPicturesRef.current = (files, at) => { void addPictures(files, at); }; });

  async function handleCutOutSave(file: File) {
    if (!editor) return;
    const url = await uploadPicture(file); // a failure throws back into the remover, which stays open
    editor.chain().focus().updateAttributes('image', { src: url, orig: null, annot: null }).run();
    setCuttingOut(null);
  }

  /** Opens the drawing tool on the selected picture — on its ORIGINAL if it was drawn on before. */
  function openAnnotator() {
    if (!editor || !editor.isActive('image')) return;
    const a = editor.getAttributes('image') as { src?: string; orig?: string | null; annot?: string | null };
    const base = a.orig || a.src;
    if (!base) return;
    let initial: Annotation[];
    try { initial = a.annot ? (JSON.parse(a.annot) as Annotation[]) : []; } catch { initial = []; }
    setAnnotating({ src: base, initial });
  }

  /** A selected drawn shape becomes a diagram shape of the same look, ready to type into. */
  function writeOnShape() {
    const el = selectedImageElement();
    if (!editor || !el) return;
    const from = editor.state.selection.from;
    const node = editor.state.doc.nodeAt(from);
    if (!node) return;
    const kind = kindFromLabel(String(node.attrs.alt ?? ''));
    const colour = decodeURIComponent(String(node.attrs.src)).match(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/)?.[1];
    const column = Math.max(200, editor.view.dom.clientWidth - 32);
    const w = Math.min(100, Math.max(12, Math.round((el.offsetWidth / column) * 100)));
    const h = kind === 'line' ? 1 : Math.max(6, Math.round((w * el.offsetHeight) / Math.max(1, el.offsetWidth)));
    insertDiagram(editor, h + 4, [newShape(kind, Math.round(50 - w / 2), 2, { w, h, ...(colour ? { fill: colour } : {}) })], { from, to: from + node.nodeSize });
  }

  /** A blank white page to compose a diagram on: every arrow, box, circle and text can be placed, moved and resized freely. */
  function openBoard() {
    const blank = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="850"><rect width="1400" height="850" fill="#FFFFFF"/></svg>');
    setShowShapesMenu(false);
    setAnnotating({ src: blank, initial: [], isNew: true });
  }

  /** Opens the cropper on the selected picture. A picture with drawings is cropped from its ORIGINAL (the drawings are removed, and can be drawn again). */
  function openCropper() {
    if (!editor || !editor.isActive('image')) return;
    const a = editor.getAttributes('image') as { src?: string; orig?: string | null; annot?: string | null };
    const hasDrawings = !!a.annot && a.annot !== '[]';
    if (hasDrawings && !confirm('This picture has drawings on it. Cropping starts from the original picture and removes the drawings (you can draw again after). Continue?')) return;
    const base = a.orig || a.src;
    if (base) setCropping({ src: base });
  }

  async function handleCroppedSave(file: File) {
    if (!editor) return;
    const url = await uploadPicture(file); // a failure throws back into the cropper, which stays open
    editor.chain().focus().updateAttributes('image', { src: url, orig: null, annot: null }).run();
    setCropping(null);
  }

  async function handleAnnotatedSave({ file, annotations, display }: { file: File; annotations: Annotation[]; display?: { width: number; height: number } }) {
    if (!editor || !annotating) return;
    if (annotating.isNew) {
      // a new drawing board: put the finished drawing into the text (nothing drawn = nothing to add)
      if (annotations.length > 0) {
        const url = await uploadPicture(file);
        // a picture that happens to be selected is not replaced: the new one goes after it
        const { selection, doc } = editor.state;
        if ('node' in selection) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(doc.resolve(selection.to), 1)));
        editor.chain().focus().insertContent({ type: 'image', attrs: { src: url, alt: 'Drawing', orig: annotating.src, annot: JSON.stringify(annotations), ...display } }).run();
      }
    } else if (annotations.length === 0) {
      // Everything was removed: go back to the plain original picture.
      editor.chain().focus().updateAttributes('image', { src: annotating.src, orig: null, annot: null }).run();
    } else {
      const url = await uploadPicture(file); // a failure throws back into the annotator, which stays open
      editor.chain().focus().updateAttributes('image', { src: url, orig: annotating.src, annot: JSON.stringify(annotations), ...(display ?? annotating.size) }).run();
    }
    setAnnotating(null);
  }

  /** The table the cursor is in: its position, node and DOM element — or null. */
  function currentTable() {
    if (!editor) return null;
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      const node = $from.node(d);
      if (node.type.name === 'table') {
        const pos = $from.before(d);
        const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
        return { node, pos, dom };
      }
    }
    return null;
  }

  /** Every column gets the width its text needs (long text wide, short text narrow), together filling the page width. */
  function autoFitColumns() {
    const t = currentTable();
    if (!editor || !t) return;
    const { weight, isPicture } = tableColumns(t.node);
    if (weight.length === 0) return;
    const available = Math.max(300, Math.round(t.dom?.getBoundingClientRect().width || 640));
    const tr = editor.state.tr;
    setColumnWidths(tr, t.pos, columnPixels(weight, isPicture, available));
    editor.view.dispatch(tr);
    setShowTableMenu(false);
  }

  /** Forget every dragged width: all columns share the page width equally again. */
  function equalColumns() {
    const t = currentTable();
    if (!editor || !t) return;
    const tr = editor.state.tr;
    t.node.descendants((n, p) => {
      if ((n.type.name === 'tableCell' || n.type.name === 'tableHeader') && n.attrs.colwidth) {
        tr.setNodeMarkup(t.pos + 1 + p, undefined, { ...n.attrs, colwidth: null });
      }
      return n.type.name === 'tableRow' || n.type.name === 'table' ? true : false;
    });
    editor.view.dispatch(tr);
    // the table's column strip does not drop widths it was given earlier by itself — clear them so the columns really even out
    t.dom?.querySelectorAll('col').forEach((c) => (c as HTMLElement).style.removeProperty('width'));
    setShowTableMenu(false);
  }

  /** Taller / shorter / automatic height for the row(s) the cursor or cell selection touches. */
  function changeRowHeight(mode: 'taller' | 'shorter' | 'auto') {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const tr = editor.state.tr;
    editor.state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type.name !== 'tableRow') return true;
      const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
      const current = (node.attrs.rowHeight as number | null) ?? Math.round(dom?.getBoundingClientRect().height ?? 40);
      const next = mode === 'auto' ? null : Math.max(28, current + (mode === 'taller' ? 14 : -14));
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, rowHeight: next });
      return false;
    });
    editor.view.dispatch(tr);
  }

  /** The audio player goes after what the cursor is in; the script, if wanted, under it. */
  function addAudio({ src, hiSrc, title, script }: { src: string; hiSrc?: string; title: string; script: string }) {
    setShowAudio(false);
    if (!editor) return;
    const { selection, doc } = editor.state;
    if ('node' in selection) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(doc.resolve(selection.to), 1)));
    const lines = script.split('\n').map((l) => l.trim()).filter(Boolean)
      .map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] }));
    editor.chain().focus().insertContent([{ type: 'audioClip', attrs: { src, title, hiSrc: hiSrc ?? '' } }, ...lines, { type: 'paragraph' }]).run();
  }

  function placeFor(): 'line' | 'own' | 'table' {
    const inBox = !!editor && (editor.isActive('tableCell') || editor.isActive('tableHeader'));
    if (shapePlace === 'table' || shapePlace === null) return inBox ? 'table' : 'line';
    return shapePlace;
  }

  /** A new shape on the right-hand border of the box the cursor is in; from there it is dragged anywhere on the table. */
  function putOverCurrentBox(src: string, label: string, viewBox: string): boolean {
    if (!editor) return false;
    const { $from } = editor.state.selection;
    for (let d = $from.depth; d > 0; d -= 1) {
      const name = $from.node(d).type.name;
      if (name !== 'tableCell' && name !== 'tableHeader') continue;
      const cellPos = $from.before(d);
      const cellWidth = (editor.view.nodeDOM(cellPos) as HTMLElement | null)?.getBoundingClientRect().width || 200;
      const [, , vw, vh] = viewBox.split(/\s+/).map(Number);
      const w = (48 / cellWidth) * 100;
      return putOver(editor, cellPos, { src: stretchableShape(src), alt: label, over: formatOver({ x: 100, y: 50, w, h: w * (vw && vh ? vh / vw : 1) }) });
    }
    return false;
  }

  function insertShape(shape: { viewBox?: string; body: (c: string) => string }, label: string) {
    // while working in a diagram the gallery adds to it
    if (editor && currentShape(editor)) { addShape(editor, kindFromLabel(label), shapeColor); setShowShapesMenu(false); return; }
    const src = shapeDataUri(shape.body(shapeColor), shape.viewBox ?? '0 0 100 100');
    const place = placeFor();
    if (place === 'table' && editor && putOverCurrentBox(src, label, shape.viewBox ?? '0 0 100 100')) { setShowShapesMenu(false); return; }
    if (place === 'line') editor?.chain().focus().insertContent({ type: 'inlinePicture', attrs: { src, alt: label } }).run();
    else editor?.chain().focus().setImage({ src, alt: label }).run();
    setShowShapesMenu(false);
  }

  // The selected picture / shape: its on-screen element, so size changes keep its proportions.
  function selectedImageElement(): HTMLImageElement | null {
    if (!editor) return null;
    const dom = editor.view.nodeDOM(editor.state.selection.from) as HTMLElement | null;
    if (!dom) return null;
    return dom instanceof HTMLImageElement ? dom : dom.querySelector('img');
  }
  function setImageSizePct(pct: number) {
    if (!editor) return;
    const el = selectedImageElement();
    if (!el) return;
    const column = Math.max(120, editor.view.dom.clientWidth - 32);
    const ratio = el.offsetWidth && el.offsetHeight ? el.offsetHeight / el.offsetWidth : (el.naturalHeight || 1) / (el.naturalWidth || 1);
    const width = Math.round(column * pct / 100);
    editor.chain().focus().updateAttributes('image', { width, height: Math.round(width * ratio) }).run();
  }
  function resetImageSize() {
    editor?.chain().focus().updateAttributes('image', { width: null, height: null }).run();
  }
  function setImageOpacity(pct: number) {
    editor?.chain().focus().updateAttributes('image', { opacity: pct >= 100 ? null : Math.max(0.1, pct / 100) }).run();
  }
  function putShapeInLineAbove() {
    if (!editor) return;
    const from = editor.state.selection.from;
    const to = textEndBefore(editor, from);
    const el = selectedImageElement();
    if (to === null || !el) return;
    shapeIntoText(editor, from, to, { width: el.offsetWidth, height: el.offsetHeight, fontPx: parseFloat(getComputedStyle(editor.view.dom).fontSize) });
    editor.view.focus();
  }
  // A shape is a small SVG; change every colour in it to the picked one.
  function recolourShape(color: string, type: 'image' | 'inlinePicture' = 'image') {
    if (!editor) return;
    const src = String(editor.getAttributes(type).src ?? '');
    const prefix = 'data:image/svg+xml,';
    if (!src.startsWith(prefix)) return;
    const svg = decodeURIComponent(src.slice(prefix.length)).replace(/(fill|stroke)="#[0-9A-Fa-f]{6}"/g, `$1="${color}"`);
    const at = editor.state.selection.from;
    editor.chain().focus().updateAttributes(type, { src: prefix + encodeURIComponent(svg) }).setNodeSelection(at).run();
  }

  // Colour and glitter never stack: choosing one clears the other. No focus() here - the colour picker must stay open.
  function applyTextColor(color: string) {
    editor?.chain().setColor(color).setMark('textStyle', { glitter: null }).run();
  }
  function applyHighlight(color: string) {
    editor?.chain().setHighlight({ color }).updateAttributes('highlight', { glitter: null }).run();
  }
  function colorPanel(kind: 'text' | 'highlight', close: () => void, short = false) {
    if (!editor) return null;
    return kind === 'text' ? (
      <ColorPanel kind="text" colors={short ? POPUP_TEXT_COLORS : TEXT_PALETTE}
        onPick={applyTextColor}
        onGlitter={(glitter) => { editor.chain().focus().unsetColor().setMark('textStyle', { glitter }).run(); close(); }}
        onClear={() => { editor.chain().focus().unsetColor().setMark('textStyle', { glitter: null }).removeEmptyTextStyle().run(); close(); }} />
    ) : (
      <ColorPanel kind="highlight" colors={HIGHLIGHT_COLORS}
        onPick={applyHighlight}
        onGlitter={(glitter) => { editor.chain().focus().unsetHighlight().setMark('highlight', { glitter }).run(); close(); }}
        onClear={() => { editor.chain().focus().unsetHighlight().run(); close(); }} />
    );
  }
  function changePage(look: PageLook) {
    if (!editor) return;
    pageRef.current = look;
    setPage(look);
    const html = joinPage(editor.getHTML(), look);
    onChange(html);
    writeDraft(effectiveDraftKey, html);
    setDraftSavedAt(Date.now());
  }
  function toggleCallout(box: BoxStyle) {
    if (!editor) return;
    // the app's own untouched boxes are saved by name only, as before; others take their name, design and colour along
    const attrs = box.custom ? { kind: box.id, title: box.label, look: box.look, color: box.color } : { kind: box.id, title: null, look: null, color: null };
    if (editor.isActive('callout')) editor.chain().focus().updateAttributes('callout', attrs).run();
    else editor.chain().focus().wrapIn('callout', attrs).run();
    setShowCalloutMenu(false);
  }

  // a new icon for the box the cursor is in
  function setBoxIcon(icon: string) {
    if (!editor) return;
    const now = editor.getAttributes('callout') as { kind?: string; title?: string | null; look?: string | null; color?: string | null };
    const own = CALLOUTS.find((c) => c.id === now.kind);
    const title = withIcon(now.title || own?.label || '', icon).trim();
    editor.chain().focus().updateAttributes('callout', { title: title || null, look: now.look || 'side', color: now.color || own?.border || '#1E3A8A' }).run();
  }

  function openFormulaDialog() {
    if (!editor) return;
    const sel = editor.state.selection as { node?: { type: { name: string }; attrs: Record<string, unknown> } };
    if (sel.node?.type.name === 'math') {
      setFormulaDialog({ latex: String(sel.node.attrs.latex ?? ''), display: !!sel.node.attrs.display, pos: editor.state.selection.from });
    } else {
      setFormulaDialog({ latex: '', display: true, pos: null });
    }
  }
  function saveFormula(latex: string, display: boolean) {
    if (!editor || !formulaDialog) return;
    const pos = formulaDialog.pos;
    if (pos !== null) {
      editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(pos, undefined, { latex, display }); return true; }).run();
    } else {
      editor.chain().focus().insertContent({ type: 'math', attrs: { latex, display } }).run();
    }
    setFormulaDialog(null);
  }
  function removeFormula() {
    if (!editor || !formulaDialog || formulaDialog.pos === null) return;
    const pos = formulaDialog.pos;
    editor.chain().focus().command(({ tr }) => { tr.delete(pos, pos + 1); return true; }).run();
    setFormulaDialog(null);
  }

  // opening any other menu shuts the heading / theme / designs menu
  useEffect(() => {
    if (showPageMenu || showCalloutMenu || showBlocksMenu || showTemplateMenu || showTableMenu || showDesignMenu || showShapesMenu) setDesignTool(null);
  }, [showPageMenu, showCalloutMenu, showBlocksMenu, showTemplateMenu, showTableMenu, showDesignMenu, showShapesMenu]);

  if (!editor) return null;

  // one menu at a time: opening a design menu shuts the others
  const openDesignTool = (tool: 'heading' | 'theme' | 'mine') => {
    setDesignTool((v) => (v === tool ? null : tool));
    setShowPageMenu(false); setShowCalloutMenu(false); setShowBlocksMenu(false); setShowTemplateMenu(false);
    setShowTableMenu(false); setShowDesignMenu(false); setShowShapesMenu(false);
  };

  const closeTableMenus = () => { setShowTableMenu(false); setCtxMenu(null); };
  const tableChain = () => editor.chain().focus();
  const inTable = editor.can().deleteTable();
  interface TableAction { label: string; icon: string; run: () => void; enabled: boolean; danger?: boolean }
  const tableActionGroups: TableAction[][] = [
    [
      { label: 'Insert row above', icon: '⬆', run: () => tableChain().addRowBefore().run(), enabled: editor.can().addRowBefore() },
      { label: 'Insert row below', icon: '⬇', run: () => tableChain().addRowAfter().run(), enabled: editor.can().addRowAfter() },
      { label: 'Insert column left', icon: '⬅', run: () => tableChain().addColumnBefore().run(), enabled: editor.can().addColumnBefore() },
      { label: 'Insert column right', icon: '➡', run: () => tableChain().addColumnAfter().run(), enabled: editor.can().addColumnAfter() },
    ],
    [
      { label: 'Delete row', icon: '✕', run: () => tableChain().deleteRow().run(), enabled: editor.can().deleteRow(), danger: true },
      { label: 'Delete column', icon: '✕', run: () => tableChain().deleteColumn().run(), enabled: editor.can().deleteColumn(), danger: true },
      { label: 'No table (keep text and pictures)', icon: '▢', run: () => { removeTableKeepContent(editor); editor.view.focus(); }, enabled: inTable },
      { label: 'Delete whole table', icon: '🗑', run: () => tableChain().deleteTable().run(), enabled: inTable, danger: true },
    ],
    [
      { label: 'Merge selected cells', icon: '⧉', run: () => tableChain().mergeCells().run(), enabled: editor.can().mergeCells() },
      { label: 'Split cell', icon: '⫼', run: () => tableChain().splitCell().run(), enabled: editor.can().splitCell() },
      { label: 'Header row on / off', icon: '▤', run: () => tableChain().toggleHeaderRow().run(), enabled: inTable },
      { label: 'Header column on / off', icon: '▥', run: () => tableChain().toggleHeaderColumn().run(), enabled: inTable },
    ],
    [
      { label: 'Auto-fit columns to the text', icon: '↔', run: autoFitColumns, enabled: inTable },
      { label: 'Equal columns (fit the page)', icon: '▥', run: equalColumns, enabled: inTable },
    ],
  ];

  const renderTableActions = () =>
    tableActionGroups.map((group, gi) => (
      <div key={gi} className={gi > 0 ? 'mt-1 border-t border-slate-100 pt-1' : ''}>
        {group.map((a) => (
          <button
            key={a.label}
            type="button"
            // keep the cursor in the table: a mousedown on a menu button must not take focus away from the editor
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { a.run(); closeTableMenus(); }}
            disabled={!a.enabled}
            className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-30 ${
              a.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span className="w-4 text-center text-xs opacity-70">{a.icon}</span>
            {a.label}
          </button>
        ))}
      </div>
    ));

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <style>{`
        .rte-content { touch-action: manipulation; }
        .rte-content { padding: 1rem; font-size: 0.875rem; color: #111111; min-height: ${minHeight}px; }
        .rte-paged .rte-content { color: inherit; }
        /* headings look like headings while writing, the same sizes as on the reading screen */
        .rte-content h1 { font-size: 1.7em; font-weight: 700; line-height: 1.25; margin: 0.8rem 0 0.5rem; }
        .rte-content h2 { font-size: 1.4em; font-weight: 700; line-height: 1.3; margin: 0.8rem 0 0.4rem; }
        .rte-content h3 { font-size: 1.15em; font-weight: 700; line-height: 1.35; margin: 0.6rem 0 0.35rem; }
        .rte-content ul { list-style: disc; padding-left: 1.5rem; margin: 0.5rem 0; }
        .rte-content ol { list-style: decimal; padding-left: 1.5rem; margin: 0.5rem 0; }
        .rte-content li { margin: 0.15rem 0; }
        .rte-content.ProseMirror a { color: #1D4ED8; text-decoration: underline; text-decoration-color: #F59E0B; text-underline-offset: 2px; background: #FEF3C7; border-radius: 3px; padding: 0 2px; cursor: text; }
        .rte-content.ProseMirror a::after { content: ' 🔗'; font-size: 0.75em; }
        .rte-content table { margin: 0.75rem 0; width: 100% !important; min-width: 0 !important; max-width: 100%; table-layout: fixed; }
        .rte-content .column-resize-handle { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background: #6366F1; pointer-events: none; z-index: 5; }
        .rte-content.resize-cursor, .rte-content .resize-cursor { cursor: col-resize; }
        .rte-content td, .rte-content th { position: relative; overflow-wrap: anywhere; word-break: break-word; min-width: 0; }
        .rte-content .selectedCell { background: #E0E7FF; }
        .rte-content [data-math] { cursor: pointer; border-radius: 6px; }
        .rte-content [data-math].ProseMirror-selectednode { outline: 2px solid #6366F1; background: #EEF2FF; }
        /* Word-style grab points on a picture / shape: 4 corner dots, 4 side bars and a "Move" grip. Shown on hover or when selected. */
        .rte-content [data-resize-container] { margin: 0.5rem 0; }
        .rte-content [data-resize-wrapper] img { margin: 0; }
        .rte-content [data-resize-container].ProseMirror-selectednode img { outline: 2px solid #4F46E5; outline-offset: 0; }
        .rte-content [data-resize-handle] { z-index: 6; opacity: 0; touch-action: none; }
        .rte-content [data-resize-container]:hover [data-resize-handle], .rte-content [data-resize-container].ProseMirror-selectednode [data-resize-handle], .rte-content [data-resize-container][data-resize-state="true"] [data-resize-handle] { opacity: 1; }
        .rte-content [data-resize-handle="top-left"], .rte-content [data-resize-handle="top-right"], .rte-content [data-resize-handle="bottom-left"], .rte-content [data-resize-handle="bottom-right"] { width: 14px; height: 14px; background: #fff; border: 3px solid #4F46E5; border-radius: 50%; z-index: 7; }
        .rte-content [data-resize-handle="top-left"] { transform: translate(-50%, -50%); cursor: nwse-resize; }
        .rte-content [data-resize-handle="top-right"] { transform: translate(50%, -50%); cursor: nesw-resize; }
        .rte-content [data-resize-handle="bottom-left"] { transform: translate(-50%, 50%); cursor: nesw-resize; }
        .rte-content [data-resize-handle="bottom-right"] { transform: translate(50%, 50%); cursor: nwse-resize; }
        .rte-content [data-resize-handle="top"], .rte-content [data-resize-handle="bottom"] { height: 12px; cursor: ns-resize; display: flex; justify-content: center; align-items: center; }
        .rte-content [data-resize-handle="left"], .rte-content [data-resize-handle="right"] { width: 12px; cursor: ew-resize; display: flex; justify-content: center; align-items: center; }
        .rte-content [data-resize-handle="top"] { transform: translateY(-50%); }
        .rte-content [data-resize-handle="bottom"] { transform: translateY(50%); }
        .rte-content [data-resize-handle="left"] { transform: translateX(-50%); }
        .rte-content [data-resize-handle="right"] { transform: translateX(50%); }
        .rte-content [data-resize-handle="top"]::after, .rte-content [data-resize-handle="bottom"]::after { content: ''; width: 28px; max-width: 60%; height: 7px; border-radius: 4px; background: #fff; border: 2px solid #4F46E5; }
        .rte-content [data-resize-handle="left"]::after, .rte-content [data-resize-handle="right"]::after { content: ''; width: 7px; height: 28px; max-height: 60%; border-radius: 4px; background: #fff; border: 2px solid #4F46E5; }
        .rte-content [data-move-grip] { position: absolute; left: 50%; top: -28px; transform: translateX(-50%); z-index: 8; white-space: nowrap; border-radius: 999px; background: #4F46E5; color: #fff; font-size: 11px; font-weight: 700; padding: 3px 10px; cursor: grab; opacity: 0; pointer-events: none; touch-action: none; user-select: none; }
        .rte-content [data-resize-container]:hover [data-move-grip], .rte-content [data-resize-container].ProseMirror-selectednode [data-move-grip] { opacity: 1; pointer-events: auto; }
        .rte-content [data-move-grip]:active { cursor: grabbing; }
        .rte-content > [data-resize-container]:first-child { margin-top: 1.75rem; }
        .rte-content img { max-width: 100%; border-radius: 8px; margin: 0.5rem 0; }
        .rte-content img[data-inline] { border-radius: 4px; }
        .rte-content .inline-pic { display: inline-block; position: relative; max-width: 100%; margin: 0 0.25em; }
        .rte-content .inline-pic.ProseMirror-selectednode img { outline: 2px solid #4F46E5; outline-offset: 2px; }
        .rte-content .inline-pic:has(> img[data-fit]) { display: block; margin: 0; }
        .rte-content :is(td, th) .inline-pic:has(> img[data-fit="stretch"]) { position: absolute; inset: 0; }
        .rte-content .inline-pic [data-pull] { position: absolute; z-index: 7; width: 13px; height: 13px; background: #fff; border: 3px solid #4F46E5; border-radius: 50%; touch-action: none; user-select: none; opacity: 0; pointer-events: none; }
        .rte-content .inline-pic:hover [data-pull], .rte-content .inline-pic.ProseMirror-selectednode [data-pull] { opacity: 1; pointer-events: auto; }
        .rte-content .inline-pic [data-pull="width"] { right: -9px; top: 50%; transform: translateY(-50%); cursor: ew-resize; }
        .rte-content .inline-pic [data-pull="height"] { bottom: -9px; left: 50%; transform: translateX(-50%); cursor: ns-resize; }
        .rte-content .inline-pic [data-pull="both"] { right: -9px; bottom: -9px; cursor: nwse-resize; }
        .rte-content .inline-pic.is-over { cursor: move; touch-action: none; }
        .rte-content .tableWrapper:has(img[data-over]) { overflow: visible; }
        /* text running beside a picture: the picture floats, the lines after it flow along its side */
        .rte-content [data-resize-container][data-wrap="left"] { float: left; margin: 0.25rem 1rem 0.5rem 0; max-width: 50%; }
        .rte-content [data-resize-container][data-wrap="right"] { float: right; margin: 0.25rem 0 0.5rem 1rem; max-width: 50%; }
        .rte-content > [data-resize-container][data-wrap]:first-child { margin-top: 1.75rem; }
        .rte-content { display: flow-root; }
        .rte-content p.is-editor-empty:first-child::before { color: #94A3B8; content: attr(data-placeholder); float: left; pointer-events: none; height: 0; }
      `}</style>

      {availableDraft && !draftDismissed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>We found unsaved changes from earlier in this browser — want them back?</span>
          <span className="flex gap-2">
            <button type="button" onClick={handleRestoreDraft} className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700">Restore</button>
            <button type="button" onClick={handleDiscardDraft} className="rounded-lg px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-100">Discard</button>
          </span>
        </div>
      )}

      {editor && pictureWords && <PictureWordsPanel editor={editor} src={pictureWords} onClose={() => setPictureWords(null)} />}
      {editor && storyOpen && <StoryPanel editor={editor} onClose={() => setStoryOpen(false)} />}
      {editor && fullRange && <ImproveFullText editor={editor} from={fullRange.from} to={fullRange.to} onClose={() => setFullRange(null)} />}
      {editor && designRange && <AutoDesignDialog editor={editor} from={designRange.from} to={designRange.to} useAi={isOwner} page={page} onClose={() => setDesignRange(null)} />}
      {phoneHtml !== null && <PhonePreview html={phoneHtml} onClose={() => setPhoneHtml(null)} />}
      {editor && (
        <BubbleMenu editor={editor} shouldShow={showTextPopup} className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
          <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Bold"><IconBold /></ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Italic"><IconItalic /></ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline"><IconUnderline /></ToolbarButton>
          <div className="mx-0.5 h-5 w-px bg-slate-200" />
          <ToolbarButton onClick={() => { setImproving(false); setPopupPanel((v) => (v === 'text' ? null : 'text')); }} active={popupPanel === 'text'} title="Text colour & glitter">
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold text-red-600">A</span>
          </ToolbarButton>
          <ToolbarButton onClick={() => { setImproving(false); setPopupPanel((v) => (v === 'highlight' ? null : 'highlight')); }} active={popupPanel === 'highlight'} title="Highlight & glitter highlight">
            <span className="flex h-4 w-4 items-center justify-center rounded bg-yellow-300 text-[10px] font-bold">H</span>
          </ToolbarButton>
          <button type="button" title="Gold highlight" aria-label="Gold highlight" onMouseDown={(e) => { e.preventDefault(); applyHighlight(GOLD); }} className="h-5 w-5 flex-shrink-0 rounded ring-1 ring-inset ring-slate-300" style={{ backgroundImage: GOLD_SHINE }} />
          <div className="mx-0.5 h-5 w-px bg-slate-200" />
          <ToolbarButton onClick={() => { setPopupPanel(null); editor.chain().focus().unsetAllMarks().run(); }} title="Clear formatting">✕</ToolbarButton>
          {isOwner && (
            <ToolbarButton onClick={() => {
              setPopupPanel(null);
              const { $from, $to, from, to } = editor.state.selection;
              if ($from.sameParent($to)) setImproving((v) => !v);
              else setFullRange({ from, to }); // several lines: keep their headings, tables and lists
            }} active={improving} title="Improve writing (AI)">
              <span className="whitespace-nowrap text-[11px] font-bold">✨ AI</span>
            </ToolbarButton>
          )}
          {isOwner && (
            <ToolbarButton onClick={() => { setPopupPanel(null); setImproving(false); setStoryOpen(true); }} title="Make the selected text a real situation with a short conversation (AI)">
              <span className="whitespace-nowrap text-[11px] font-bold">🎭 Situation</span>
            </ToolbarButton>
          )}
          {improving && <div className="absolute left-0 top-full z-30 mt-1"><ImproveWriting editor={editor} onClose={() => setImproving(false)} /></div>}
          {popupPanel && (
            <div className="absolute left-0 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto">{colorPanel(popupPanel, () => setPopupPanel(null), true)}</div>
          )}
        </BubbleMenu>
      )}

      {/* Never scrolls away — it's a normal-flow sibling of the scrolling content box below,
          not a `sticky` element inside it, which is what let a dropdown here (Table, Colors)
          spill out and be visible below the toolbar instead of getting clipped at the
          content box's edge. */}
      <div className="relative flex flex-wrap items-center gap-1 rounded-t-xl border-b border-slate-100 bg-white p-2">

        <ToolbarButton onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Undo (Ctrl+Z)"><IconUndo /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Redo (Ctrl+Y)"><IconRedo /></ToolbarButton>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <select
          onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
          value={editor.getAttributes('textStyle').fontFamily ?? ''}
          className="cursor-pointer rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          title="Font family"
        >
          <option value="" disabled>Font</option>
          {FONT_FAMILIES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>

        <select
          onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
          value={editor.getAttributes('textStyle').fontSize ?? ''}
          className="cursor-pointer rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          title="Font size"
        >
          <option value="" disabled>Size</option>
          {FONT_SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <ToolbarButton onClick={() => stepTextSize(editor, -1)} title="Smaller letters (Ctrl+[)"><span className="text-[11px] font-bold">A−</span></ToolbarButton>
        <ToolbarButton onClick={() => stepTextSize(editor, 1)} title="Bigger letters (Ctrl+])"><span className="text-sm font-bold">A+</span></ToolbarButton>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Bold (Ctrl+B)"><IconBold /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Italic (Ctrl+I)"><IconItalic /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline (Ctrl+U)"><IconUnderline /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Strikethrough"><IconStrike /></ToolbarButton>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <div>
          <ToolbarButton onClick={() => { setShowTextColors((v) => !v); setShowHighlights(false); }} title="Text color">
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold text-red-600">A</span>
          </ToolbarButton>
          {showTextColors && <div className="absolute left-0 top-full z-20 mt-1">{colorPanel('text', () => setShowTextColors(false))}</div>}
        </div>

        <div>
          <ToolbarButton onClick={() => { setShowHighlights((v) => !v); setShowTextColors(false); }} active={editor.isActive('highlight')} title="Highlight">
            <span className="flex h-4 w-4 items-center justify-center rounded bg-yellow-300 text-[10px] font-bold">H</span>
          </ToolbarButton>
          {showHighlights && <div className="absolute left-0 top-full z-20 mt-1">{colorPanel('highlight', () => setShowHighlights(false))}</div>}
        </div>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <ToolbarButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Bullet list"><IconBulletList /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Numbered list"><IconNumberList /></ToolbarButton>

        <div className="mx-1 h-5 w-px bg-slate-200" />

        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Align left"><IconAlignLeft /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Align center"><IconAlignCenter /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="Align right"><IconAlignRight /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} title="Justify"><IconAlignJustify /></ToolbarButton>

        {/* line break: Table, Image, Shapes and the watermark lock sit on their own second row */}
        <div className="h-0 basis-full" />

        <ToolbarButton onClick={() => openDesignTool('heading')} active={editor.isActive('heading') || designTool === 'heading'} title="Heading: make this line a title or heading, with a ready design">
          <span className="whitespace-nowrap text-[11px] font-bold">🔠 Heading</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => openDesignTool('theme')} active={!!page.theme || designTool === 'theme'} title="Lesson theme: one colour for headings, tables and boxes">
          <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-bold"><span className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: page.theme || 'conic-gradient(#1E3A8A, #047857, #C2410C, #6D28D9, #1E3A8A)' }} />Theme</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => { setDesignTool(null); setDesignRange(editor.state.selection.empty ? { from: 0, to: editor.state.doc.content.size } : blockRange(editor.state)); }} title="Design this page: plain lines become headings, lists, boxes, steps and tables. Your words stay the same.">
          <span className="whitespace-nowrap text-[11px] font-bold">✨ Design page</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => openDesignTool('mine')} active={designTool === 'mine'} title="My designs: save a box or table you made and use it again">
          <span className="whitespace-nowrap text-[11px] font-bold">⭐ My designs</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => { setDesignTool(null); setPhoneHtml(joinPage(editor.getHTML(), pageRef.current)); }} title="See how this page looks on a phone">
          <span className="whitespace-nowrap text-[11px] font-bold">📱 Phone view</span>
        </ToolbarButton>
        {designTool && (
          <div ref={designMenuRef} className="absolute left-2 top-full z-20 mt-1 max-h-[65vh] max-w-[calc(100%-1rem)] overflow-y-auto">
            {designTool === 'heading' && <HeadingMenu editor={editor} />}
            {designTool === 'theme' && <ThemePanel value={page.theme} onPick={(theme) => changePage({ ...pageRef.current, theme })} />}
            {designTool === 'mine' && <MyDesignsMenu editor={editor} onClose={() => setDesignTool(null)} />}
          </div>
        )}
        <div className="h-0 basis-full" />

        <div>
          <ToolbarButton onClick={() => setShowTableMenu((v) => !v)} title="Table options"><IconTable /></ToolbarButton>
          {showTableMenu && (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-[70vh] w-64 max-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl">
              <div className="px-3 pb-1 pt-1.5 text-xs font-semibold text-slate-400">
                Insert table — {gridHover.c} × {gridHover.r}
              </div>
              <div className="px-3 pb-2" onMouseLeave={() => setGridHover({ r: 3, c: 3 })}>
                {Array.from({ length: 6 }, (_, r) => (
                  <div key={r} className="flex gap-1 pb-1">
                    {Array.from({ length: 6 }, (_, c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Insert a ${c + 1} by ${r + 1} table`}
                        onMouseEnter={() => setGridHover({ r: r + 1, c: c + 1 })}
                        onClick={() => { editor.chain().focus().insertTable({ rows: r + 1, cols: c + 1, withHeaderRow: true }).updateAttributes('table', { tableStyle: 'bordered-grid' }).run(); closeTableMenus(); }}
                        className={`h-5 w-5 rounded-sm border ${r < gridHover.r && c < gridHover.c ? 'border-indigo-400 bg-indigo-100' : 'border-slate-300 bg-white'}`}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 pb-1 pt-1 text-xs font-semibold text-slate-400">
                {inTable ? 'This table' : 'Click inside a table first'}
              </div>
              {renderTableActions()}
              <div className="my-1 border-t border-slate-100" />
              <div className="flex items-center gap-1.5 px-3 py-2">
                <span className="mr-1 text-sm text-slate-700">Row height</span>
                <button onClick={() => changeRowHeight('shorter')} disabled={!inTable} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-30">− Shorter</button>
                <button onClick={() => changeRowHeight('taller')} disabled={!inTable} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-30">+ Taller</button>
                <button onClick={() => changeRowHeight('auto')} disabled={!inTable} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-30">Auto</button>
              </div>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 py-1 text-xs font-semibold text-slate-400">Table Style</div>
              <div className="grid grid-cols-2 gap-1.5 px-3 py-2">
                {TABLE_STYLES.map((st) => (
                  <button
                    key={st.value}
                    onClick={() => editor.chain().focus().updateAttributes('table', { tableStyle: st.value }).run()}
                    className={`rounded-lg border px-2 py-1.5 text-left text-xs font-medium transition ${
                      editor.getAttributes('table').tableStyle === st.value
                        ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 py-1 text-xs font-semibold text-slate-400">Cell Color</div>
              <div className="flex flex-wrap gap-1.5 px-3 py-2">
                {CELL_COLORS.map((c) => (
                  <button key={c} onClick={() => editor.chain().focus().setCellAttribute('backgroundColor', c).run()}
                    style={{ backgroundColor: c }} className="h-6 w-6 rounded border border-slate-300" />
                ))}
                <button onClick={() => editor.chain().focus().setCellAttribute('backgroundColor', null).run()}
                  title="No color" className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 text-xs text-slate-500">✕</button>
              </div>
            </div>
          )}
        </div>

        <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageFileChange} className="hidden" />
        {ctxMenu && createPortal(
          <div
            // a click inside the menu must not reach the window "close" listener before the button's own click
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
            style={{
              position: 'fixed',
              left: Math.max(8, Math.min(ctxMenu.x, window.innerWidth - 248)),
              top: Math.max(8, Math.min(ctxMenu.y, window.innerHeight - 420)),
              zIndex: 60,
            }}
            className="max-h-[80vh] w-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1.5 shadow-2xl"
          >
            {renderTableActions()}
            <div className="mt-1 border-t border-slate-100 px-3 py-2">
              <div className="mb-1.5 text-xs font-semibold text-slate-400">Cell color</div>
              <div className="flex flex-wrap gap-1.5">
                {CELL_COLORS.map((c) => (
                  <button key={c} type="button" onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { editor.chain().focus().setCellAttribute('backgroundColor', c).run(); closeTableMenus(); }}
                    style={{ backgroundColor: c }} className="h-5 w-5 rounded border border-slate-300" />
                ))}
                <button type="button" onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { editor.chain().focus().setCellAttribute('backgroundColor', null).run(); closeTableMenus(); }}
                  title="No color" className="flex h-5 w-5 items-center justify-center rounded border border-slate-300 text-[10px] text-slate-500">✕</button>
              </div>
            </div>
          </div>,
          document.body
        )}
        <ToolbarButton onClick={() => { inlinePickRef.current = false; sidePickRef.current = false; imageInputRef.current?.click(); }} title="Insert image">
          {uploadingImage ? <IconSpinner /> : <IconImage />}
        </ToolbarButton>
        <ToolbarButton onClick={() => { inlinePickRef.current = false; sidePickRef.current = true; imageInputRef.current?.click(); }} title="Picture beside the text - put the cursor in a heading or its points (or select the lines) first">
          <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-bold"><IconImage className="h-3.5 w-3.5" />+ Text</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => { inlinePickRef.current = true; sidePickRef.current = false; imageInputRef.current?.click(); }} title="Small picture inside the text - put the cursor in front of a word or line first. Good for icons, ticks and logos.">
          <span className="flex items-center gap-0.5 text-[11px] font-bold"><IconImage className="h-3.5 w-3.5" />Aa</span>
        </ToolbarButton>
        <div>
          <ToolbarButton onClick={() => { setShowPageMenu((v) => !v); setShowCalloutMenu(false); }} active={!!page.color || page.border !== 'none'} title="Page colour & page border">
            <span className="flex items-center gap-1 text-[11px] font-bold"><span className="inline-block h-4 w-3.5 rounded-sm border-2 border-slate-600 bg-amber-100" />Page</span>
          </ToolbarButton>
          {showPageMenu && <div className="absolute left-0 top-full z-20 mt-1 max-h-[65vh] overflow-y-auto"><PagePanel look={page} onChange={changePage} /></div>}
        </div>
        <div>
          <ToolbarButton onClick={() => { setShowCalloutMenu((v) => !v); setShowPageMenu(false); }} active={editor.isActive('callout')} title="Callout box (Tip, Important, Remember, Example)">
            <span className="text-[11px] font-bold">💡 Box</span>
          </ToolbarButton>
          {showCalloutMenu && (
            <BoxMenu isOwner={isOwner} inBox={editor.isActive('callout')} onPick={toggleCallout} title={String(editor.getAttributes('callout').title || CALLOUTS.find((c) => c.id === editor.getAttributes('callout').kind)?.label || '')} onIcon={setBoxIcon} onRemove={() => { editor.chain().focus().lift('callout').run(); setShowCalloutMenu(false); }} />
          )}
        </div>
        <ToolbarButton onClick={() => editor.chain().focus().insertContent(wrongRightHtml()).run()} title="Wrong vs Right box: what NOT to say and what to say instead">
          <span className="whitespace-nowrap text-[11px] font-bold">❌✅ Don’t / Do</span>
        </ToolbarButton>
        <div>
          <ToolbarButton onClick={() => { setShowBlocksMenu((v) => !v); setShowCalloutMenu(false); setShowPageMenu(false); }} active={showBlocksMenu} title="Ready-made colourful blocks: steps, good side / watch out, before / after, big numbers">
            <span className="whitespace-nowrap text-[11px] font-bold">🎨 Blocks</span>
          </ToolbarButton>
          {showBlocksMenu && (
            <div className="absolute left-0 top-full z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
              {BLOCK_CHOICES.map((b) => (
                <button key={b.id} type="button" onClick={() => { editor.chain().focus().insertContent(b.html()).run(); setShowBlocksMenu(false); }} className="mb-1 block w-full rounded px-2 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100">{b.label}</button>
              ))}
            </div>
          )}
        </div>
        <ToolbarButton onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Divider line">
          <span className="inline-block w-4 text-center text-base font-bold leading-4">―</span>
        </ToolbarButton>
        {isOwner && <>
        <ToolbarButton title="Improve writing with AI - the whole text, or only the part you have selected" onClick={() => {
          const { from, to, empty } = editor.state.selection;
          setImproving(false);
          setFullRange(empty ? { from: 0, to: editor.state.doc.content.size } : { from, to });
        }}>
          <span className="whitespace-nowrap text-[11px] font-bold">✨ AI Improve</span>
        </ToolbarButton>
        <ToolbarButton title="Make the selected text (or the paragraph the cursor is in) a real situation with a short conversation - AI" onClick={() => {
          const { empty, $from } = editor.state.selection;
          if (empty && $from.parent.isTextblock) editor.commands.setTextSelection({ from: $from.start(), to: $from.end() });
          setImproving(false);
          setStoryOpen(true);
        }}>
          <span className="whitespace-nowrap text-[11px] font-bold">🎭 Situation</span>
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive('taskList')} title="Checklist (readers can tick the boxes)">
          <span className="text-[11px] font-bold">☑ List</span>
        </ToolbarButton>
        <div>
          <ToolbarButton onClick={() => { setShowTemplateMenu((v) => !v); setShowPageMenu(false); setShowCalloutMenu(false); }} title="Ready-made page templates">
            <span className="text-[11px] font-bold">📄 Template</span>
          </ToolbarButton>
          {showTemplateMenu && (
            <div className="absolute left-0 top-full z-20 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
              {PAGE_TEMPLATES.map((t) => (
                <button key={t.id} type="button" onClick={() => { setShowTemplateMenu(false); editor.chain().focus().insertContent(t.html).run(); }} className="block w-full rounded px-2 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100">{t.label}</button>
              ))}
            </div>
          )}
        </div>
        </>}

        {annotatable && (
          <button
            type="button"
            onClick={openAnnotator}
            disabled={!editor.isActive('image')}
            title={editor.isActive('image') ? 'Draw arrows, circles, brackets and text on this picture' : 'Click a picture in the text first, then use this to draw on it'}
            className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
          >
            ✏️ Draw on picture
          </button>
        )}

        <ToolbarButton onClick={openFormulaDialog} title="Insert a maths formula (ROI, CAGR, EMI…)" active={editor.isActive('math')}>
          <span className="inline-block w-4 text-center text-base font-bold leading-4">∑</span>
        </ToolbarButton>

        {isOwner && (
          <ToolbarButton onClick={() => setShowAudio(true)} title="Audio: write a call script and have it read out, or upload a recording">
            <span className="whitespace-nowrap text-xs font-bold leading-4">🔊 Audio</span>
          </ToolbarButton>
        )}

        {isOwner && (
          <div>
            <ToolbarButton onClick={() => { setShowDesignMenu((v) => !v); setShowShapesMenu(false); }} title="Diagram: shapes you can write on" active={showDesignMenu}>
              <span className="whitespace-nowrap text-xs font-bold leading-4">🔷 Diagram</span>
            </ToolbarButton>
            {showDesignMenu && (
              <div className="absolute left-0 top-full z-20 mt-1 max-h-80 w-80 max-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-400">Ready diagrams</p>
                  <div className="flex items-center gap-1 text-xs font-semibold text-slate-600">
                    <span>Boxes</span>
                    <button type="button" aria-label="One box less" onClick={() => setWantedBoxes((v) => Math.max(2, v - 1))} className="h-7 w-7 rounded-md border border-slate-300 bg-white font-bold hover:bg-slate-100">−</button>
                    <span data-box-count className="w-6 text-center tabular-nums">{wantedBoxes}</span>
                    <button type="button" aria-label="One box more" onClick={() => setWantedBoxes((v) => Math.min(12, v + 1))} className="h-7 w-7 rounded-md border border-slate-300 bg-white font-bold hover:bg-slate-100">+</button>
                  </div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-1.5">
                  {DIAGRAM_LAYOUTS.map((d) => {
                    const n = boxCount(d, wantedBoxes);
                    return (
                      <button key={d.key} type="button" onClick={() => { if (editor) insertLayout(editor, d.key, n); setShowDesignMenu(false); }} className="rounded-lg border border-slate-200 px-2 py-2 text-left text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50">
                        {d.label}{n !== wantedBoxes && <span className="font-normal text-slate-400"> ({n})</span>}
                      </button>
                    );
                  })}
                </div>
                <p className="mb-1.5 text-xs font-semibold text-slate-400">One shape (click inside a diagram first to add to it)</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {SHAPE_KINDS.map((k) => (
                    <button key={k.kind} type="button" onClick={() => { if (editor) addShape(editor, k.kind); setShowDesignMenu(false); }} className="rounded-lg border border-slate-200 px-2 py-1.5 text-left text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50">{k.label}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <ToolbarButton onClick={() => { setShowShapesMenu((v) => !v); setShowDesignMenu(false); }} title="Insert shape"><IconShapes /></ToolbarButton>
          {showShapesMenu && (
            <div className="absolute left-0 top-full z-20 mt-1 w-72 max-w-full rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="mb-3 flex items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-slate-400">Color</span>
                {SHAPE_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setShapeColor(c)}
                    style={{ backgroundColor: c }}
                    aria-label={`Shape color ${c}`}
                    className={`h-5 w-5 rounded-full border-2 transition ${shapeColor === c ? 'border-slate-400' : 'border-transparent'}`}
                  />
                ))}
              </div>
              <button type="button" onClick={openBoard} className="mb-3 w-full rounded-lg bg-indigo-600 px-3 py-2 text-left text-xs font-semibold text-white hover:bg-indigo-700">
                🎨 Drawing board
                <span className="block font-normal text-indigo-100">Place arrows, boxes, circles &amp; text anywhere and move them freely</span>
              </button>
              <div className="mb-3">
                <p className="mb-1.5 text-xs font-semibold text-slate-400">Put the shape</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {([['line', 'In the text line'], ['own', 'On its own line'], ...(editor.isActive('tableCell') || editor.isActive('tableHeader') ? [['table', 'Over the table (on a border)'] as const] : [])] as const).map(([value, text]) => (
                    <button key={text} type="button" aria-pressed={placeFor() === value} onClick={() => setShapePlace(value)} className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${placeFor() === value ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-indigo-50'}`}>
                      {text}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{placeFor() === 'line' ? 'Click in your text first: the shape goes exactly there.' : placeFor() === 'table' ? 'The shape appears on the border of this box. Drag it anywhere on the table.' : 'A bigger shape on a separate line, which you can drag about.'}</p>
              </div>
              {SHAPE_GROUPS.map((group) => (
                <div key={group.label} className="mb-2 last:mb-0">
                  <p className="mb-1.5 text-xs font-semibold text-slate-400">{group.label}</p>
                  <div className="grid grid-cols-6 gap-1.5">
                    {group.shapes.map((s) => (
                      <button
                        key={s.key}
                        onClick={() => insertShape(s, s.label)}
                        title={s.label}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 p-1 hover:border-indigo-300 hover:bg-indigo-50"
                      >
                        <svg viewBox={s.viewBox ?? '0 0 100 100'} className="h-full w-full" dangerouslySetInnerHTML={{ __html: s.body(shapeColor) }} />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {showProtectControl && (
          <>
            <div className="mx-1 h-5 w-px bg-slate-200" />
            <div>
              <ToolbarButton onClick={() => setShowProtectMenu((v) => !v)} active={watermark!.enabled || !!noCopy} title="Protect this content (watermark, disable copying)">
                🔒
              </ToolbarButton>
              {showProtectMenu && (
                <div className="absolute right-0 top-full z-20 mt-1 w-72 max-w-full rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">Content Protection</p>
                  <label className="mb-2 flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={watermark!.enabled} onChange={(e) => onWatermarkChange!({ ...watermark!, enabled: e.target.checked })} />
                    Watermark
                  </label>
                  {watermark!.enabled && (
                    <div className="mb-3 space-y-2 border-l-2 border-slate-100 pl-3">
                      <input
                        value={watermark!.text ?? ''}
                        onChange={(e) => onWatermarkChange!({ ...watermark!, text: e.target.value })}
                        placeholder="Watermark text (e.g. your company name)"
                        className="w-full rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
                      />
                      <div className="flex gap-1.5">
                        {(['horizontal', 'diagonal', 'vertical'] as const).map((o) => (
                          <button
                            key={o}
                            type="button"
                            onClick={() => onWatermarkChange!({ ...watermark!, orientation: o })}
                            className={`flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold capitalize transition ${
                              watermark!.orientation === o ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {o}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-500">Light</span>
                        <input
                          type="range"
                          min={3}
                          max={40}
                          value={watermark!.opacity}
                          onChange={(e) => onWatermarkChange!({ ...watermark!, opacity: Number(e.target.value) })}
                          className="flex-1"
                        />
                        <span className="text-[11px] text-slate-500">Dark</span>
                      </div>
                    </div>
                  )}
                  {onNoCopyChange && (
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={!!noCopy} onChange={(e) => onNoCopyChange(e.target.checked)} />
                      Disable copy &amp; right-click
                    </label>
                  )}
                  <p className="mt-2 text-[11px] text-slate-400">Stays on this content even if it's cloned to another company — only your own account can change it.</p>
                </div>
              )}
            </div>
          </>
        )}

        {toolbarExtra && (
          <>
            <div className="mx-1 h-5 w-px bg-slate-200" />
            {toolbarExtra}
          </>
        )}

      </div>

      {/* The watermark's containing block must be the INNER div (natural height, grows with
          content), not the outer scroll box — that box's height is capped by max-h-[70vh],
          so an overlay sized against it only ever covers the first screenful and scrolls
          away, exactly as reported ("only shows at the top"). Nesting it one level in fixes
          that: the inner div is as tall as the actual content, so `inset-0` covers all of it
          and it scrolls along with the text underneath it. */}
      {toolsOpen && editor.isActive('math') && (
        <div className="flex flex-wrap items-center gap-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
          <span className="font-semibold">∑ Formula selected</span>
          <button type="button" onClick={openFormulaDialog} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">✏️ Edit formula</button>
          <span className="text-indigo-600">(or double-click it)</span>
        </div>
      )}

      {formulaDialog && (
        <FormulaModal
          initialLatex={formulaDialog.latex}
          initialDisplay={formulaDialog.display}
          editing={formulaDialog.pos !== null}
          onSave={saveFormula}
          onRemove={removeFormula}
          onClose={() => setFormulaDialog(null)}
        />
      )}

      {toolsOpen && isOwner && (() => {
        const at = currentShape(editor);
        if (!at) return null;
        const btn = 'rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-indigo-50';
        const btnOn = 'rounded-md border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 font-semibold text-white';
        return (
          <div data-shape-bar className="flex flex-wrap items-center gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[&>*]:shrink-0 border-b border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs">
            <span className="font-bold text-indigo-900">Shape</span>
            {DIAGRAM_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Shape colour ${c}`} onClick={() => setShape(editor, { fill: c })} style={{ backgroundColor: c }} className={`h-6 w-6 rounded-full border-2 ${at.node.attrs.fill === c ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300'}`} />
            ))}
            <input type="color" aria-label="Any shape colour" value={String(at.node.attrs.fill) === 'none' ? '#ffffff' : String(at.node.attrs.fill)} onChange={(e) => setShape(editor, { fill: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-white" />
            <button type="button" aria-pressed={at.node.attrs.fill === 'none'} className={at.node.attrs.fill === 'none' ? btnOn : btn} onClick={() => setShape(editor, { fill: 'none', edge: at.node.attrs.edge || '#1E3A8A' })} title="No colour inside the box, only its outline">⊘ No colour</button>
            <span className="mx-1 font-bold text-indigo-900">Outline</span>
            {OUTLINE_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Outline colour ${c}`} onClick={() => setShape(editor, { edge: c })} style={{ borderColor: c }} className={`h-6 w-6 rounded-md border-[3px] bg-white ${at.node.attrs.edge === c ? 'ring-2 ring-indigo-400' : ''}`} />
            ))}
            <input type="color" aria-label="Any outline colour" value={String(at.node.attrs.edge || '#1e3a8a')} onChange={(e) => setShape(editor, { edge: e.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-white" />
            <button type="button" className={btn} onClick={() => setShape(editor, { edge: '' })}>No outline</button>
            <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => stepTextSize(editor, -1)} title="Smaller letters (Ctrl+[)">A−</button>
            <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => stepTextSize(editor, 1)} title="Bigger letters (Ctrl+])">A+</button>
            <button type="button" className={btn} onClick={() => setShape(editor, { size: 0, fs: 2.6, box: 'hug', min: 0 })} title="The box takes exactly the height of its writing">Fit box to text</button>
            <span className="mx-1 font-bold text-indigo-900">Writing</span>
            {(['left', 'center', 'right'] as const).map((side) => (
              <button key={side} type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => alignWriting(editor, ['diagramShape'], side)}>{side === 'left' ? '⬅ Left' : side === 'center' ? '↔ Centre' : 'Right ➡'}</button>
            ))}
            {([['top', '⬆ Top'], ['', '↕ Middle'], ['bottom', '⬇ Bottom']] as const).map(([va, label]) => (
              <button key={label} type="button" aria-pressed={String(at.node.attrs.va ?? '') === va} className={String(at.node.attrs.va ?? '') === va ? btnOn : btn} onMouseDown={(e) => e.preventDefault()} onClick={() => setShape(editor, { va })}>{label}</button>
            ))}
            <button type="button" className={btn} onClick={() => setShape(editor, { turn: (Number(at.node.attrs.turn) - 15) % 360 })}>⟲ Tilt</button>
            <button type="button" className={btn} onClick={() => setShape(editor, { turn: (Number(at.node.attrs.turn) + 15) % 360 })}>⟳ Tilt</button>
            <button type="button" className={btn} onClick={() => swapShape(editor)}>⇄ Horizontal / Vertical</button>
            <button type="button" aria-pressed={!!Number(at.node.attrs.shadow)} className={btn} onClick={() => setShape(editor, { shadow: Number(at.node.attrs.shadow) ? 0 : 1, frame: '' })}>Shadow</button>
            <button type="button" aria-pressed={!!Number(at.node.attrs.depth)} className={Number(at.node.attrs.depth) ? btnOn : btn} onClick={() => setShape(editor, { depth: Number(at.node.attrs.depth) ? 0 : 1, frame: '' })}>3D</button>
            <button type="button" aria-expanded={showFrames} className={showFrames ? btnOn : btn} onMouseDown={(e) => e.preventDefault()} onClick={() => setShowFrames((v) => !v)}>🖼 Frames</button>
            <button type="button" aria-pressed={!!Number(at.node.attrs.pin)} className={Number(at.node.attrs.pin) ? btnOn : btn} onClick={() => setShape(editor, { pin: Number(at.node.attrs.pin) ? 0 : 1 })}>📌 Pin</button>
            <button type="button" className={btn} onClick={() => orderShape(editor, 'front')}>To front</button>
            <button type="button" className={btn} onClick={() => orderShape(editor, 'back')}>To back</button>
            <button type="button" className={btn} onClick={() => duplicateShape(editor)}>Copy shape</button>
            <button type="button" className={`${btn} text-red-600`} onClick={() => removeShape(editor)}>Delete shape</button>
            <span className="mx-1 font-bold text-indigo-900">Diagram</span>
            {(() => {
              const boxes = diagramBoxes(at.diagram, at.diagramPos);
              const layout = diagramLayout(boxes.layout);
              const arrange = (key: string, count: number) => {
                const next = diagramLayout(key);
                if (!next) return;
                const fits = next.lead + boxCount(next, count) * next.per;
                // never drop written boxes without asking
                if (boxes.shapes > fits && !window.confirm(`Only ${boxCount(next, count)} boxes will stay, the others are removed. Continue?`)) return;
                arrangeDiagram(editor, key, count);
              };
              return (
                <>
                  {layout && (
                    <span className="flex items-center gap-1">
                      <span className="font-semibold text-slate-600">Boxes</span>
                      <button type="button" aria-label="Remove the last box" disabled={boxes.count <= layout.min} className={`${btn} disabled:opacity-40`} onMouseDown={(e) => e.preventDefault()} onClick={() => arrange(layout.key, boxes.count - 1)}>−</button>
                      <span data-box-count className="w-5 text-center font-bold tabular-nums">{boxes.count}</span>
                      <button type="button" aria-label="Add a box" disabled={boxes.count >= layout.max} className={`${btn} disabled:opacity-40`} onMouseDown={(e) => e.preventDefault()} onClick={() => arrange(layout.key, boxes.count + 1)}>+</button>
                      <button type="button" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => arrange(layout.key, boxes.count)} title="Line every box and arrow up again">✨ Tidy up</button>
                    </span>
                  )}
                  <select aria-label="Change the diagram's shape" value="" onChange={(e) => { const next = diagramLayout(e.target.value); if (next) arrange(next.key, Math.ceil(Math.max(1, boxes.shapes - next.lead) / next.per)); }} className={btn}>
                    <option value="">{layout ? 'Change shape…' : 'Line up as…'}</option>
                    {DIAGRAM_LAYOUTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                  </select>
                </>
              );
            })()}
            <button type="button" className={`${btn} text-red-600`} onClick={() => { if (window.confirm('Delete the whole diagram?')) removeDiagram(editor); }}>Delete diagram</button>
            {showFrames && (
              <>
                <FramePicker kind="shape" label="This shape" value={at.node.attrs.frame} onPick={(frame) => setShape(editor, { frame: frame ?? '', shadow: 0, depth: 0 })} />
                <FramePicker kind="drawing" label="Whole drawing" value={at.diagram.attrs.frame} onPick={(frame) => setDrawingFrame(editor, frame)} />
              </>
            )}
          </div>
        );
      })()}

      {/* taking the table away stays in plain sight here, not inside a menu */}
      {toolsOpen && inTable && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
          <span className="font-semibold">▦ Table</span>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { removeTableKeepContent(editor); editor.view.focus(); }} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100" title="The table goes; the writing and pictures in it stay">No table (keep text and pictures)</button>
          {(() => {
            const t = currentTable();
            if (!t || !hasPhoto(t.node)) return null;
            return (
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-600">Pictures in this table:</span>
                {PICTURE_COLUMN_SIZES.map((z) => (
                  <button key={z.label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { fitTablePictures(editor, t.pos, z.share); editor.view.focus(); }} className="rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100" title="Every picture fits its box, the picture column gets this width and the words take the rest">{z.label}</button>
                ))}
              </span>
            );
          })()}
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-600" title="Drag over several boxes to change them together">Writing in box:</span>
            {(['left', 'center', 'right'] as const).map((side) => (
              <button key={side} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignWriting(editor, CELLS, side)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100">{side === 'left' ? '⬅ Left' : side === 'center' ? '↔ Centre' : 'Right ➡'}</button>
            ))}
            {([['top', '⬆ Top'], ['middle', '↕ Middle'], ['bottom', '⬇ Bottom']] as const).map(([place, label]) => (
              <button key={place} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => placeInCells(editor, place)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100">{label}</button>
            ))}
          </span>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tableChain().deleteTable().run()} className="rounded-md border border-red-300 bg-white px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50" title="The table and everything in it is removed">Delete table</button>
          <span className="text-slate-500">Changed your mind? Press Undo.</span>
        </div>
      )}

      {toolsOpen && (() => {
        const at = currentSidePicture(editor);
        if (!at?.selected) return null;
        const a = at.node.attrs as { side: string; size: number | string; fit: string; va: string; tall: number | string };
        const size = cleanPictureSize(a.size);
        const btn = 'rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100';
        const on = 'rounded-md border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 font-semibold text-white';
        const choice = (name: string, value: string, label: string, current: string) => (
          <button key={value} type="button" aria-pressed={current === value} className={current === value ? on : btn} onMouseDown={(e) => e.preventDefault()} onClick={() => setSidePicture(editor, { [name]: value })}>{label}</button>
        );
        return (
          <div data-sidepic-bar className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            <span className="font-semibold">🖼 Picture beside text</span>
            <span className="flex items-center gap-1.5">{choice('side', 'left', '⬅ Picture left', a.side)}{choice('side', 'right', 'Picture right ➡', a.side)}</span>
            <span className="flex items-center gap-1.5">
              <span className="font-semibold">Width</span>
              <button type="button" aria-label="Narrower picture" disabled={size <= PICTURE_MIN} className={`${btn} disabled:opacity-40`} onMouseDown={(e) => e.preventDefault()} onClick={() => setSidePicture(editor, { size: cleanPictureSize(size - 5) })}>−</button>
              <span className="w-9 text-center tabular-nums">{size}%</span>
              <button type="button" aria-label="Wider picture" disabled={size >= PICTURE_MAX} className={`${btn} disabled:opacity-40`} onMouseDown={(e) => e.preventDefault()} onClick={() => setSidePicture(editor, { size: cleanPictureSize(size + 5) })}>+</button>
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold">Height</span>
              <button type="button" aria-label="Shorter picture" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => stepPictureHeight(editor, -40)}>−</button>
              <button type="button" aria-pressed={!Number(a.tall)} className={Number(a.tall) ? btn : on} onMouseDown={(e) => e.preventDefault()} onClick={() => setSidePicture(editor, { tall: 0 })}>Same as text</button>
              <button type="button" aria-label="Taller picture" className={btn} onMouseDown={(e) => e.preventDefault()} onClick={() => stepPictureHeight(editor, 40)}>+</button>
            </span>
            <span className="flex items-center gap-1.5">{choice('fit', 'whole', 'Whole picture', a.fit)}{choice('fit', 'stretch', 'Stretch to fill', a.fit)}</span>
            <span className="flex items-center gap-1.5">{choice('va', 'top', '⬆ Top', a.va)}{choice('va', 'middle', '↕ Middle', a.va)}{choice('va', 'bottom', '⬇ Bottom', a.va)}</span>
            <button type="button" className={btn} onClick={() => { inlinePickRef.current = false; sidePickRef.current = true; imageInputRef.current?.click(); }}>Change picture</button>
            <button type="button" className={`${btn} text-red-600`} onClick={() => removeSidePicture(editor)}>Remove picture (keep text)</button>
          </div>
        );
      })()}

      {toolsOpen && editor.isActive('inlinePicture') && (() => {
        const p = editor.getAttributes('inlinePicture') as Record<string, unknown>;
        const em = cleanInlineEm(p.em);
        const w = cleanInlineWidth(p.w);
        const fit = cleanInlineFit(p.fit);
        const inBox = editor.isActive('tableCell') || editor.isActive('tableHeader');
        const line = cleanInlineLine(p.line);
        const btn = 'rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100';
        const on = 'rounded-md border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 font-semibold text-white';
        // the picture stays selected after a change, so several changes can be made one after another
        const set = (attrs: Record<string, unknown>) => { const at = editor.state.selection.from; editor.chain().focus().updateAttributes('inlinePicture', attrs).setNodeSelection(at).run(); };
        const shape = isShapeSrc(p.src);
        const at = editor.state.selection.from;
        const over = parseOver(p.over);
        if (over) {
          const scale = (by: number) => set({ over: formatOver({ ...over, w: over.w * by, h: over.h * by }) });
          return (
            <div className="space-y-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
              <p><span className="font-semibold">{shape ? '🔷 Shape over the table' : '🖼 Picture over the table'}</span><span className="text-indigo-600"> — drag it anywhere on the table, also onto a border. Pull the round points to resize; arrow keys move it a little.</span></p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Size</span>
                <button type="button" onClick={() => scale(0.85)} className={btn} title="Smaller">−</button>
                <button type="button" onClick={() => scale(1.18)} className={btn} title="Bigger">+</button>
                {shape && <span className="ml-2 font-semibold">Colour</span>}
                {shape && SHAPE_COLORS.map((c) => (
                  <button key={c} type="button" title={c} onClick={() => recolourShape(c, 'inlinePicture')} className="h-5 w-5 rounded-full ring-1 ring-inset ring-slate-300" style={{ backgroundColor: c }} />
                ))}
                <button type="button" onClick={() => set({ over: null, w: null, fit: null })} className={`${btn} ml-2`}>Put inside the box</button>
                <button type="button" onClick={() => editor.chain().focus().deleteSelection().run()} className="rounded-md border border-red-300 bg-white px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50">{shape ? 'Remove shape' : 'Remove picture'}</button>
                {isOwner && !shape && <FramePicker kind="picture" label="Frames" value={p.frame} onPick={(frame) => set({ frame })} />}
              </div>
            </div>
          );
        }
        // one side at a time: the other side stays as it looks now
        // the size as it looks now, in text heights (a fitted picture has no saved size of its own)
        const shown = () => {
          const el = selectedImageElement();
          if (!el) return { w: w ?? em, em };
          const font = parseFloat(getComputedStyle(el).fontSize) || 14;
          const rect = el.getBoundingClientRect();
          return { w: fit ? rect.width / font : w ?? rect.width / font, em: fit ? rect.height / font : em };
        };
        const stretch = (dw: number, dh: number) => {
          const now = shown();
          set({ fit: null, w: cleanInlineWidth(Math.max(0.6, now.w + dw)), em: cleanInlineEm(Math.max(0.6, now.em + dh)), ...(shape ? { src: stretchableShape(String(p.src)) } : {}) });
        };
        const bigger = (by: number) => {
          const now = shown();
          const next = cleanInlineEm(Math.max(0.6, now.em + by));
          set({ fit: null, em: next, w: w || fit ? cleanInlineWidth(now.w * (next / now.em)) : null });
        };
        return (
          <div className="space-y-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{shape ? '🔷 Shape in the text line' : '🖼 Small picture in the text'}</span>
              <span className="text-indigo-600">— pull the round points on it: right = width, bottom = height, corner = both. Drag the picture itself to move it in the text; press Delete to remove it.</span>
              {canJoinNextLine(editor, at) && (
                <button type="button" onClick={() => { joinNextLine(editor, at); editor.view.focus(); }} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">⤴ Bring the next line beside it</button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Size</span>
                {INLINE_PICTURE_SIZES.map((z) => (
                  <button key={z.label} type="button" onClick={() => set({ em: z.em, w: null, fit: null })} className={em === z.em && !w && !fit ? on : btn}>{z.label}</button>
                ))}
                <button type="button" onClick={() => bigger(-0.2)} className={btn} title="A little smaller">−</button>
                <button type="button" onClick={() => bigger(0.2)} className={btn} title="A little bigger">+</button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Width</span>
                <button type="button" onClick={() => stretch(-0.4, 0)} className={btn} title="Narrower">−</button>
                <button type="button" onClick={() => stretch(0.4, 0)} className={btn} title="Wider">+</button>
                <span className="ml-2 font-semibold">Height</span>
                <button type="button" onClick={() => stretch(0, -0.4)} className={btn} title="Shorter">−</button>
                <button type="button" onClick={() => stretch(0, 0.4)} className={btn} title="Taller">+</button>
                {w && !fit && <button type="button" onClick={() => set({ w: null })} className={btn}>Original shape</button>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Box</span>
                <button type="button" onClick={() => set({ fit: 'width', w: null })} className={fit === 'width' ? on : btn} title="The whole picture in its own shape, as wide as the box">Fit to box</button>
                {inBox && <button type="button" onClick={() => set({ fit: 'stretch', w: null })} className={fit === 'stretch' ? on : btn} title="No empty space left in the table box. Nothing is cut, but the picture is pulled taller or wider">Stretch to fill box</button>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Position</span>
                {INLINE_PICTURE_LINES.map((l) => (
                  <button key={l.id} type="button" onClick={() => set({ line: l.id })} className={line === l.id ? on : btn}>{l.label}</button>
                ))}
              </div>
              {shape && (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">Colour</span>
                  {SHAPE_COLORS.map((c) => (
                    <button key={c} type="button" title={c} onClick={() => recolourShape(c, 'inlinePicture')} className="h-5 w-5 rounded-full ring-1 ring-inset ring-slate-300" style={{ backgroundColor: c }} />
                  ))}
                </div>
              )}
              {shape && <button type="button" onClick={() => { shapeOutOfText(editor, at); editor.view.focus(); }} className={btn}>Put on its own line</button>}
              {inBox && (
                <button type="button" onClick={() => { const img = selectedImageElement(); const cell = img?.closest<HTMLElement>('td, th'); if (!img || !cell) return; const r = img.getBoundingClientRect(); const c = cell.getBoundingClientRect(); set({ fit: null, over: formatOver({ x: 100, y: 50, w: (r.width / c.width) * 100, h: (r.height / c.width) * 100 }), ...(shape ? { src: stretchableShape(String(p.src)) } : {}) }); }} className={btn} title="Lift it out of the text so it can lie on a border, anywhere on the table">Move freely over the table</button>
              )}
              <button type="button" onClick={() => editor.chain().focus().deleteSelection().run()} className="rounded-md border border-red-300 bg-white px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-50">{shape ? 'Remove shape' : 'Remove picture'}</button>
              {isOwner && !shape && <FramePicker kind="picture" label="Frames" value={p.frame} onPick={(frame) => set({ frame })} />}
            </div>
          </div>
        );
      })()}

      {toolsOpen && editor.isActive('image') && (() => {
        const img = editor.getAttributes('image') as Record<string, unknown>;
        const shape = isShapeSrc(img.src) && !img.annot; // a saved drawing is a picture that can be drawn on again
        const opacityPct = Math.round((Number(img.opacity) > 0 && Number(img.opacity) < 1 ? Number(img.opacity) : 1) * 100);
        const align = (img.align as string) || 'left';
        const btn = 'rounded-md border border-indigo-300 bg-white px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100';
        const on = 'rounded-md border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 font-semibold text-white';
        return (
          <div className="space-y-2 border-b border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{shape ? '🔷 Shape selected' : '🖼 Picture selected'}</span>
              <span className="text-indigo-600">— drag the round corner dots{shape ? ' or the side bars to make it bigger, thinner, longer or fatter' : ' to resize it'}; drag it with the mouse (or “✥ Move”) up, down, left or right{shape ? '; let go on a line of words to put it inside that line' : ''}; the arrow keys nudge it (Shift = bigger steps).</span>
              {shape && textEndBefore(editor, editor.state.selection.from) !== null && (
                <button type="button" onClick={putShapeInLineAbove} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">↥ Put it beside the words above</button>
              )}
              {!shape && (
                <button type="button" onClick={openCropper} className={btn}>✂ Crop</button>
              )}
              {!shape && (
                <button type="button" onClick={() => { if (!img.annot || confirm('This removes the drawings on the picture (you can draw again after). Continue?')) setCuttingOut({ src: String(img.orig || img.src) }); }} className={btn}>🪄 Remove background</button>
              )}
              {isOwner && (
                <div className="flex w-full flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-500">Effects</span>
                  {PICTURE_EFFECTS.map(([key, label]) => {
                    const on = String(img.fx ?? '').split(' ').includes(key);
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => editor.chain().focus().updateAttributes('image', { fx: toggleEffect(img.fx, key), ...(EDGE_EFFECTS.includes(key) ? { frame: null } : {}) }).run()} className={`rounded-md border px-2.5 py-1.5 font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}>{label}</button>
                    );
                  })}
                  <button type="button" onClick={() => editor.chain().focus().updateAttributes('image', { fx: null }).run()} className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-500 hover:bg-indigo-50">No effect</button>
                </div>
              )}
              {isOwner && !shape && (
                <FramePicker kind="picture" label="Frames" value={img.frame} onPick={(frame) => editor.chain().focus().updateAttributes('image', { frame, fx: effectsBesideFrame(img.fx) }).run()} />
              )}
              {!shape && isOwner && typeof img.src === 'string' && (
                <button type="button" onClick={() => setPictureWords(String(img.src))} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700" title="The AI reads the words written inside this picture and adds them below it as normal text">
                  📖 Read the words in this picture (AI)
                </button>
              )}
              {shape && isOwner && (
                <button type="button" onClick={writeOnShape} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">✍ Write on this shape</button>
              )}
              {(annotatable || isOwner || !!img.annot) && !shape && (
                <button type="button" onClick={openAnnotator} className="rounded-md bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">
                  ✏️ Draw arrows, circles, brackets &amp; text on it
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold">Size</span>
                {[25, 50, 75, 100].map((p) => (
                  <button key={p} type="button" onClick={() => setImageSizePct(p)} className={btn}>{p}%</button>
                ))}
                {!!(img.width || img.height) && <button type="button" onClick={resetImageSize} className={btn}>Original</button>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Transparency</span>
                <input
                  type="range" min={10} max={100} step={5} value={opacityPct}
                  onChange={(e) => setImageOpacity(Number(e.target.value))}
                  className="h-1.5 w-28 accent-indigo-600" aria-label="Picture transparency"
                />
                <span className="w-9 tabular-nums">{opacityPct}%</span>
                <button type="button" onClick={() => setImageOpacity(100)} className={opacityPct === 100 ? on : btn}>Solid</button>
                <button type="button" onClick={() => setImageOpacity(60)} className={opacityPct === 60 ? on : btn}>Light</button>
                <button type="button" onClick={() => setImageOpacity(30)} className={opacityPct === 30 ? on : btn}>Transparent</button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold">Place</span>
                {(['left', 'center', 'right'] as const).map((a) => (
                  <button key={a} type="button" onClick={() => editor.chain().focus().updateAttributes('image', { align: a, x: null, gap: null, wrap: null }).run()} className={align === a && !img.x && !img.wrap ? on : btn}>
                    {a === 'left' ? '⬅ Left' : a === 'center' ? '↔ Centre' : 'Right ➡'}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">Text beside it</span>
                <button type="button" onClick={() => editor.chain().focus().updateAttributes('image', { wrap: 'left', align: null, x: null, gap: null }).run()} className={img.wrap === 'left' ? on : btn} title="The picture stays on the left and the next lines of text run along its right side">⬅ Picture left, text on right</button>
                <button type="button" onClick={() => editor.chain().focus().updateAttributes('image', { wrap: 'right', align: null, x: null, gap: null }).run()} className={img.wrap === 'right' ? on : btn} title="The picture stays on the right and the next lines of text run along its left side">Picture right, text on left ➡</button>
                {!!img.wrap && <button type="button" onClick={() => editor.chain().focus().updateAttributes('image', { wrap: null }).run()} className={btn}>No text beside it</button>}
              </div>
              {shape && (
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">Colour</span>
                  {SHAPE_COLORS.map((c) => (
                    <button key={c} type="button" title={c} onClick={() => recolourShape(c)} className="h-5 w-5 rounded-full ring-1 ring-inset ring-slate-300" style={{ backgroundColor: c }} />
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <div className="max-h-[70vh] overflow-y-auto">
        <div className={`relative ${page.color || page.border !== 'none' ? 'rte-paged m-2' : ''}`} data-page-theme={page.theme || undefined} style={pageStyle(page)}>
          <EditorContent editor={editor} {...(showProtectControl ? noCopyProps(!!noCopy) : {})} />
          {showProtectControl && <ContentWatermark config={watermark!} />}
        </div>
      </div>

      <RteLinksPanel editor={editor} />

      <div className="flex items-center justify-between gap-2 rounded-b-xl border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-400">
        <span>
          {editor.storage.characterCount.words().toLocaleString()} words · {editor.storage.characterCount.characters().toLocaleString()} characters
        </span>
        {!toolsOpen && hasTools(editor) && <span data-tools-hint className="font-semibold text-indigo-500">Double-click the picture, shape or table for its tools</span>}
        {draftSavedAt && <span>Saved locally {new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
      </div>

      {cropping && (
        <ImageCropper src={cropping.src} onCancel={() => setCropping(null)} onSave={handleCroppedSave} />
      )}

      {cuttingOut && (
        <BackgroundRemover src={cuttingOut.src} onCancel={() => setCuttingOut(null)} onSave={handleCutOutSave} />
      )}

      {showAudio && <AudioStudio onAdd={addAudio} onClose={() => setShowAudio(false)} />}

      {annotating && (
        <ImageAnnotator design={isOwner} startSelected={annotating.select} src={annotating.src} initial={annotating.initial} title={annotating.isNew ? 'Drawing board' : undefined} onCancel={() => setAnnotating(null)} onSave={handleAnnotatedSave} />
      )}

      {pendingImageFile && (
        <ImageEditModal
          file={pendingImageFile}
          title="Resize & Frame Photo"
          // beside text the picture starts whole: nothing of it is cut unless the writer picks a shape
          defaultFrame={sidePickRef.current ? 'whole' : undefined}
          onCancel={() => { setPendingImageFile(null); inlinePickRef.current = false; }}
          onConfirm={handleEditedImageConfirm}
        />
      )}
    </div>
  );
}

export default RichTextEditor;