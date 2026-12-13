// The "Saved successfully" / "Not saved" message at the top of the screen (the bottom would cover the Save buttons on phones) (see utils/saveFeedback).

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { onSaveNotice, type SaveNotice } from '../../utils/saveFeedback';

export default function SaveToast() {
  const [notice, setNotice] = useState<SaveNotice | null>(null);

  useEffect(() => onSaveNotice(setNotice), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.ok ? 3000 : 8000);
    return () => clearTimeout(t);
  }, [notice]);

  return createPortal(
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[10000] flex justify-center px-4">
      {notice && (
        <div className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-2xl ${notice.ok ? 'bg-emerald-600' : 'bg-red-600'}`}>
          <span aria-hidden className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white/25 text-base">{notice.ok ? '✓' : '!'}</span>
          <span>{notice.text}</span>
          <button type="button" aria-label="Close message" onClick={() => setNotice(null)} className="ml-1 rounded px-1 text-white/80 hover:text-white">✕</button>
        </div>
      )}
    </div>,
    document.body
  );
}
