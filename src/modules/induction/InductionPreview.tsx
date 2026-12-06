// "Preview as employee" for the WHOLE Induction: the employee's own Induction screen - the days with their open / locked look, then
// every day with its cards, readers and tests - exactly as the employee meets it. Nothing is read from or saved to anyone's record.

import { useState } from 'react';
import PreviewModal from '../../components/shared/PreviewModal';
import Induction from '../../components/learning/Induction';
import { LOCATIONS } from '../../constants/locations';

export default function InductionPreview({ onClose }: { onClose: () => void }) {
  const [openAll, setOpenAll] = useState(false);
  const [city, setCity] = useState('');
  return (
    <PreviewModal
      wide
      title="Induction"
      onClose={onClose}
      extra={(
        <>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            📍 As an employee in
            <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-lg border border-white/20 bg-slate-800 px-2 py-1 text-xs text-white">
              <option value="">Everything (all locations)</option>
              {LOCATIONS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
            <input type="checkbox" checked={openAll} onChange={(e) => setOpenAll(e.target.checked)} className="h-4 w-4" />
            Open every day (skip “finish the previous day first”)
          </label>
        </>
      )}
    >
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <Induction preview previewLocation={city} openAll={openAll} />
      </div>
    </PreviewModal>
  );
}
