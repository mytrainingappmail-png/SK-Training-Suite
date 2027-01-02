// "📱 Phone view": the page as it looks on a phone. It is drawn in its own small window (an iframe 375 wide), so the
// app's phone rules (stacked pictures, narrow tables) really apply.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { showHtml } from '../../utils/showHtml';
import { fitTableColumns } from './TranslatableHtml';

const PHONE_WIDTH = 375;

export default function PhonePreview({ html, onClose }: { html: string; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [page] = useState(() => {
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map((n) => n.outerHTML).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styles}<style>html,body{margin:0;background:#fff;min-height:0}body{padding:14px}</style></head><body><div class="prose max-w-none text-sm" data-reading="">${showHtml(html)}</div></body></html>`;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-2 bg-slate-900/70 p-3" role="dialog" aria-label="Phone view">
      <div className="flex w-full items-center justify-between gap-2 text-white" style={{ maxWidth: PHONE_WIDTH + 16 }}>
        <p className="text-xs font-semibold">📱 How it looks on a phone</p>
        <button type="button" onClick={onClose} className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900">Close</button>
      </div>
      <div className="min-h-0 w-full flex-1 overflow-hidden rounded-[28px] border-8 border-slate-800 bg-white shadow-2xl" style={{ maxWidth: PHONE_WIDTH + 16, maxHeight: 760 }}>
        <iframe
          ref={frame}
          title="Phone view"
          srcDoc={page}
          sandbox="allow-same-origin"
          onLoad={() => { const body = frame.current?.contentDocument?.body; if (body) fitTableColumns(body); }}
          className="h-full w-full border-0"
        />
      </div>
    </div>,
    document.body,
  );
}
