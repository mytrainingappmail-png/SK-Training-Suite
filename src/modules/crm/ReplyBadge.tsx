import { replyText } from '../../utils/crmSignals';

/** "Reply within 3h" / "Reply overdue by 2d" for a lead nobody has contacted yet. */
export default function ReplyBadge({ due, now }: { due: number | null; now: number }) {
  if (due === null) return null;
  const { text, late } = replyText(due, now);
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${late ? 'border-red-300 bg-red-50 text-red-700' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
      {text}
    </span>
  );
}
