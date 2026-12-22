import { temperature } from '../../utils/crmScore';

export function ScoreChip({ score }: { score: number }) {
  const t = temperature(score);
  return (
    <span className="whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ color: t.colour, borderColor: t.colour }} title={t.label}>
      {score} - {t.label}
    </span>
  );
}

export function PendingChip() {
  return <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Closed Lost pending</span>;
}
