// Remove the background of a picture that is in the text. The outer background goes at once; anything left over is
// removed by tapping on it. Saving makes a NEW see-through PNG; the earlier picture is not changed.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { removeOuterBackground, removePatch } from '../../utils/removeBackground';

const MAX_SIDE = 1600;

async function loadPixels(src: string): Promise<ImageData> {
  const res = await fetch(src, { mode: 'cors' });
  if (!res.ok) throw new Error('The picture could not be loaded.');
  const bmp = await createImageBitmap(await res.blob());
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export default function BackgroundRemover({ src, onCancel, onSave }: {
  src: string;
  onCancel: () => void;
  onSave: (file: File) => Promise<void>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [original, setOriginal] = useState<ImageData | null>(null);
  const [strength, setStrength] = useState(30);
  const [taps, setTaps] = useState<{ x: number; y: number }[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    loadPixels(src).then((p) => { if (alive) setOriginal(p); }).catch(() => { if (alive) setError('The picture could not be opened.'); });
    return () => { alive = false; };
  }, [src]);

  // always worked out again from the original, so the slider and Undo never pile damage on damage
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !original) return;
    canvas.width = original.width;
    canvas.height = original.height;
    const work = new ImageData(new Uint8ClampedArray(original.data), original.width, original.height);
    removeOuterBackground(work.data, work.width, work.height, strength);
    for (const t of taps) removePatch(work.data, work.width, work.height, t.x, t.y, strength);
    canvas.getContext('2d')!.putImageData(work, 0, 0);
  }, [original, strength, taps]);

  function tap(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget;
    const box = canvas.getBoundingClientRect();
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(((e.clientY - box.top) / box.height) * canvas.height)));
    setTaps((t) => [...t, { x, y }]);
  }

  async function save() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    setError('');
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('empty');
      await onSave(new File([blob], `no-background-${Date.now()}.png`, { type: 'image/png' }));
    } catch {
      setError('Could not save the picture. Please try again.');
      setSaving(false);
    }
  }

  // drawn on the page itself, so a form or pop-up around the editor cannot shift or cut it
  return createPortal(
    <div className="fixed inset-0 z-[200] flex flex-col bg-slate-950 text-slate-100">
      <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
        <h3 className="mr-auto truncate text-sm font-bold">🪄 Remove background</h3>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white">Cancel</button>
        <button type="button" onClick={() => void save()} disabled={saving || !original} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50">
          {saving ? 'Saving…' : 'Use this picture'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
        <label className="flex items-center gap-2 font-semibold">Strength
          <input type="range" min={5} max={100} step={5} value={strength} onChange={(e) => setStrength(Number(e.target.value))} className="w-36 accent-violet-500" />
        </label>
        <button type="button" onClick={() => setTaps((t) => t.slice(0, -1))} disabled={!taps.length} className="rounded-lg border border-slate-700 px-3 py-1.5 font-semibold disabled:opacity-40">Undo tap</button>
        <span className="text-slate-400">Tap on any part that is still left. Best for plain, one-colour backgrounds.</span>
      </div>
      {error && <p className="bg-red-900/60 px-3 py-2 text-xs">{error}</p>}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
        {!original && !error && <p className="text-sm text-slate-400">Loading…</p>}
        <canvas ref={canvasRef} onPointerDown={tap} className={`max-h-full max-w-full cursor-crosshair ${original ? '' : 'hidden'}`}
          style={{ background: 'repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 0 0 / 20px 20px' }} />
      </div>
    </div>,
    document.body,
  );
}
