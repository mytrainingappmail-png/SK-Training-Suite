// A drop-in for "render this admin-written HTML" on the employee side, with a small button that switches the text to
// Hinglish (Hindi in Devanagari with the usual English words kept in English) and back. The choice is remembered, so once someone prefers Hinglish every page
// they open follows it. The button only appears when translation has been switched on for the platform and the text has
// real words in it. The translated HTML is sanitised exactly like the original before it is shown.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { showHtml } from "../../utils/showHtml";
import ListenButton from "./ListenButton";
import LessonVideoPlayer from "./LessonVideoPlayer";
import { ReadingStyleButton, ReadingStylePanel, useReadingPanel } from "./ReadingStyleControls";
import { usePictureZoom } from "./PictureZoom";
import { hasPhotos, useReadingStyle } from "../../utils/readingStyle";
import { speechSupported } from "../../utils/readAloud";
import { enhanceAudioLanguage } from "../../utils/audioLanguage";
import { isTranslationAvailable, translateToHinglish, setContentLang, useContentLang } from "../../services/translate/hinglishService";

type Props = { html: string | null | undefined; className?: string } & Omit<React.HTMLAttributes<HTMLDivElement>, "dangerouslySetInnerHTML" | "children">;

const hasWords = (html: string) => /[A-Za-z]{3,}/.test(html.replace(/<[^>]*>/g, " "));
/** Only a real piece of reading gets the Listen button, not a one-line note. */
const worthListening = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().length >= 200;

/** A table whose columns were dragged / auto-fitted keeps those widths, but as percentages of the table — so on a phone the
 * same proportions simply get narrower instead of forcing sideways scrolling. */
export function fitTableColumns(root: HTMLElement) {
  root.querySelectorAll("table").forEach((table) => {
    const cols = Array.from(table.querySelectorAll<HTMLTableColElement>("colgroup > col"));
    const given = cols.map((c) => parseFloat(c.style.width));
    const known = given.filter((w) => Number.isFinite(w) && w > 0);
    if (cols.length === 0 || known.length === 0) return;
    // columns the author never dragged count as an average-width column
    const average = Math.max(40, known.reduce((a, b) => a + b, 0) / known.length);
    const px = given.map((w) => (Number.isFinite(w) && w > 0 ? w : average));
    const total = px.reduce((a, b) => a + b, 0);
    cols.forEach((c, i) => { c.style.width = `${((px[i] / total) * 100).toFixed(2)}%`; c.style.minWidth = "0"; });
    table.style.width = "100%";
    table.style.minWidth = "0";
  });
}

export default function TranslatableHtml({ html, className, ...rest }: Props) {
  const contentRef = useRef<HTMLDivElement>(null);
  const source = html ?? "";
  const lang = useContentLang();
  const [available, setAvailable] = useState(false);
  const [translated, setTranslated] = useState<{ for: string; html: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [videoOpen, setVideoOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    isTranslationAvailable().then((ok) => alive && setAvailable(ok));
    return () => { alive = false; };
  }, []);

  const wantHinglish = lang === "hinglish" && available && hasWords(source);

  useEffect(() => {
    if (!wantHinglish) return;
    let alive = true;
    setBusy(true);
    setError("");
    translateToHinglish(source)
      .then((out) => alive && setTranslated({ for: source, html: out }))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Translation is not available right now."))
      .finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [wantHinglish, source]);

  const showing = wantHinglish && translated && translated.for === source && !error ? translated.html : source;
  const canOffer = available && hasWords(source);
  const canListen = worthListening(source);
  const canWatch = canListen && speechSupported();

  // how this reader likes it: letter size and page colour (their own choice, on their own device)
  const style = useReadingStyle();
  const panel = useReadingPanel();
  const { onPictureClick, viewer } = usePictureZoom();
  const photos = useMemo(() => hasPhotos(source), [source]);

  // the same object while the words are the same, so React does not write the content in again (a playing video would restart)
  const inner = useMemo(() => ({ __html: showHtml(showing) }), [showing]);

  // after every render of the content (original or translated), turn dragged pixel widths into proportions - before the screen is
  // painted, so a wide table never pushes the page wider even for a moment
  // (on EVERY render: React can write the content in again after a state change - e.g. when the translation check finishes -
  // and the widths must be converted again; the conversion is safe to repeat)
  useLayoutEffect(() => { if (contentRef.current) fitTableColumns(contentRef.current); });

  // a recording with a Hinglish version gets its English | Hinglish switch (set to the reader's choice; they can change just that player)
  useLayoutEffect(() => { if (contentRef.current) enhanceAudioLanguage(contentRef.current, lang); });

  return (
    <div>
      {(canOffer || canListen) && (
        <div className="mb-2 flex flex-wrap items-center gap-2 px-2 pt-2 print:hidden">
          {canListen && <ListenButton resetKey={showing} getText={() => contentRef.current?.innerText ?? ""} />}
          {canWatch && <button
            type="button"
            onClick={() => setVideoOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 active:scale-95"
          >
            🎬 Watch as video
          </button>}
          {canOffer && <button
            type="button"
            onClick={() => setContentLang(lang === "hinglish" ? "en" : "hinglish")}
            className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95"
          >
            🌐 {lang === "hinglish" ? "Read in English" : "Read in Hinglish"}
          </button>}
          {canListen && <ReadingStyleButton open={panel.open} onToggle={panel.toggle} />}
          {canListen && panel.open && <ReadingStylePanel />}
          {canListen && photos && <span className="text-[11px] text-slate-400">🔍 Tap a picture to see it bigger</span>}
          {busy && <span className="text-xs text-slate-500">Translating to Hinglish…</span>}
          {error && <span className="text-xs text-amber-700">{error}</span>}
          {wantHinglish && !busy && !error && translated?.for === source && (
            <span className="text-[11px] text-slate-400">Auto-translated — a few lines may read slightly differently</span>
          )}
        </div>
      )}
      {videoOpen && <LessonVideoPlayer html={source} title="Lesson video" onClose={() => setVideoOpen(false)} />}
      <div
        ref={contentRef}
        className={className}
        dangerouslySetInnerHTML={inner}
        {...rest}
        data-reading=""
        data-paper={style.paper === "white" ? undefined : style.paper}
        style={style.size === 1 ? rest.style : { ...rest.style, zoom: style.size }}
        onClick={(e) => { rest.onClick?.(e); onPictureClick(e); }}
      />
      {viewer}
    </div>
  );
}
