import type { ReactNode } from 'react';

/** A centred box over the screen (above the lead panel). */
export default function Modal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-2 sm:p-6" onClick={(e) => e.stopPropagation()}>
      <div className="w-full max-w-xl rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
        <h3 className="mb-3 text-lg font-bold text-slate-900">{title}</h3>
        {children}
      </div>
    </div>
  );
}
