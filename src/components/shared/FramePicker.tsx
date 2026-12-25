import { FRAMES, type FrameKind } from './frames';

/** A row of little samples, one for each ready frame. Pressing the chosen one again takes the frame off. */
export default function FramePicker({ kind, label, value, onPick }: {
  kind: FrameKind;
  label: string;
  value: unknown;
  onPick: (frame: string | null) => void;
}) {
  return (
    <div role="group" aria-label={label} data-frame-picker={kind} className="flex w-full flex-wrap items-center gap-1 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[&>*]:shrink-0">
      <span className="mr-1 font-bold text-slate-500">{label}</span>
      <button type="button" aria-pressed={!value} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(null)} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-500 hover:bg-indigo-50">No frame</button>
      {FRAMES[kind].map(([key, name]) => (
        <button
          key={key} type="button" title={name} aria-label={name} aria-pressed={value === key}
          onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(value === key ? null : key)}
          className={`flex h-11 w-[3.6rem] items-center justify-center overflow-hidden rounded-md border-2 ${value === key ? 'border-indigo-600 bg-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-300'}`}
        >
          <span aria-hidden className={`frame-thumb thumb-${kind} block h-6 w-9`} data-frame={key} />
        </button>
      ))}
    </div>
  );
}
