// Tap a picture in a lesson or script to see it over the whole screen; tap again to go closer and move around it.
// The page's watermark, if it has one, is laid over the big picture too.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { canEnlarge } from '../../utils/readingStyle';

/** `ratio` is the picture's width divided by its height. */
interface Shown { src: string; mark: string; ratio: number }

/** The watermark lying on (or under) this writing: looked for beside it, then beside each box around it. */
function watermarkNear(from: Element): string {
  for (let el: Element | null = from; el && el !== document.body; el = el.parentElement) {
    const mark = el.querySelector<HTMLElement>(':scope > [data-watermark]');
    if (mark) return mark.style.backgroundImage;
  }
  return '';
}

function Viewer({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  // null = the whole picture; a point (0..1 across and down) = zoomed in on that spot
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const close = spot !== null;
  // as large as the screen allows, small pictures too
  const whole = `min(100%, (100dvh - 5.5rem) * ${shown.ratio})`;

  useLayoutEffect(() => {
    if (!spot || !area.current || !frame.current) return;
    area.current.scrollLeft = spot.x * frame.current.offsetWidth - area.current.clientWidth / 2;
    area.current.scrollTop = spot.y * frame.current.offsetHeight - area.current.clientHeight / 2;
  }, [spot]);

  useEffect(() => {
    // caught before anything underneath, so Escape closes only the picture and not the window it was opened from
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Picture"
      data-picture-zoom
      // clicks here must not reach the page or window behind (React passes them up through a portal)
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="fixed inset-0 z-[1000] flex select-none flex-col bg-slate-950/95 print:hidden"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <span className="text-xs text-slate-300">{close ? 'Scroll to move around. Tap to go back.' : 'Tap the picture to zoom in.'}</span>
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold hover:bg-white/25">✕ Close</button>
      </div>
      <div ref={area} className="flex min-h-0 flex-1 overflow-auto overscroll-contain p-3">
        <div ref={frame} className="relative m-auto shrink-0" style={{ width: close ? `calc(${whole} * 2.5)` : `calc(${whole})` }}>
          <img
            src={shown.src}
            alt=""
            draggable={false}
            onClick={(e) => {
              e.stopPropagation();
              const box = e.currentTarget.getBoundingClientRect();
              setSpot(close ? null : { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
            }}
            className={`block w-full rounded-lg bg-white ${close ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
          />
          {shown.mark && <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: shown.mark, backgroundRepeat: 'repeat' }} />}
        </div>
      </div>
    </div>
  );
}

/** Give `onPictureClick` to the box holding the writing and put `viewer` anywhere beside it. */
export function usePictureZoom(): { onPictureClick: (e: ReactMouseEvent<HTMLElement>) => void; viewer: ReactNode } {
  const [shown, setShown] = useState<Shown | null>(null);
  const onClose = useCallback(() => setShown(null), []);

  const onPictureClick = (e: ReactMouseEvent<HTMLElement>) => {
    const img = e.target as HTMLImageElement;
    if (img.tagName !== 'IMG') return;
    const box = img.getBoundingClientRect();
    const taken = !!img.closest('a, button, [data-shape], [role="button"]');
    if (!canEnlarge({ src: img.currentSrc || img.src, width: box.width, height: box.height, taken })) return;
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : box.width / box.height;
    setShown({ src: img.currentSrc || img.src, mark: watermarkNear(e.currentTarget), ratio });
  };

  return { onPictureClick, viewer: shown ? createPortal(<Viewer shown={shown} onClose={onClose} />, document.body) : null };
}
