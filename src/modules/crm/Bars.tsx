// Small bar chart made with plain boxes: one or two series, the number written next to each bar.

import { card } from './ui';

export interface BarRow {
  key: string;
  label: string;
  value: number;
  second?: number;
}

interface Props {
  title: string;
  rows: BarRow[];
  series?: [string, string];
  suffix?: string;
  onPick?: (key: string) => void;
  note?: string;
}

export default function Bars({ title, rows, series, suffix = '', onPick, note }: Props) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.value, r.second ?? 0]));
  const bar = (value: number, tone: string, name: string) => (
    <span className="flex items-center gap-2" title={`${name}: ${value}${suffix}`}>
      <span className="h-2.5 rounded-r" style={{ width: `${(value / max) * 85}%`, minWidth: value ? 3 : 0, background: tone }} />
      <span className="text-xs tabular-nums text-slate-600">{value}{suffix}</span>
    </span>
  );

  return (
    <section className={card}>
      <h3 className="font-bold text-slate-900">{title}</h3>
      {note && <p className="text-xs text-slate-500">{note}</p>}
      {series && (
        <p className="mt-1 flex gap-3 text-xs text-slate-600">
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--crm-series-1)' }} />{series[0]}</span>
          <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--crm-series-2)' }} />{series[1]}</span>
        </p>
      )}
      {rows.length === 0 ? <p className="py-4 text-center text-sm text-slate-400">No data yet.</p> : (
        <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.key}>
              <button type="button" disabled={!onPick} onClick={() => onPick?.(r.key)}
                className={`grid w-full grid-cols-[7rem_1fr] items-center gap-2 rounded-lg px-1 py-0.5 text-left sm:grid-cols-[9rem_1fr] ${onPick ? 'hover:bg-slate-50' : 'cursor-default'}`}>
                <span className="truncate text-sm text-slate-700" title={r.label}>{r.label}</span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  {bar(r.value, 'var(--crm-series-1)', series?.[0] ?? title)}
                  {series && bar(r.second ?? 0, 'var(--crm-series-2)', series[1])}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
