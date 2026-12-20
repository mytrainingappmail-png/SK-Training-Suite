// "How was this?" - 1 to 5 stars and an optional line, shown after an employee finishes a lesson, an Induction day or a
// Project. One rating per person per item (they can change it). The company admin sees the averages in Reports -> Ratings.
// Not shown in a preview, and the owner can switch it off per company in Company Controls.

import { useEffect, useState } from 'react';
import { getCurrentUser } from '../../services/auth/session';
import { loadLearningSettings } from '../../services/learningSettings/learningSettingsService';
import { loadMyRating, saveMyRating } from '../../services/engagement/engagementService';
import type { RatingKind } from '../../services/engagement/engagementService';

interface Props { kind: RatingKind; itemId: string; title: string; preview?: boolean }

const WORDS = ['', 'Poor', 'Not great', 'Okay', 'Good', 'Excellent'];

export default function RatingPrompt({ kind, itemId, title, preview = false }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (preview) return;
    let alive = true;
    setLoaded(false); setSaved(false); setStars(0); setComment(''); setError('');
    void (async () => {
      const s = await loadLearningSettings();
      if (!alive || !s.rating) return;
      setEnabled(true);
      const mine = await loadMyRating(kind, itemId).catch(() => null);
      if (!alive) return;
      if (mine) { setStars(mine.stars); setComment(mine.comment); setSaved(true); }
      setLoaded(true);
    })();
    return () => { alive = false; };
  }, [kind, itemId, preview]);

  if (preview || !enabled || !loaded) return null;

  async function save(value: number) {
    const user = getCurrentUser();
    if (!user) { setError('Please log in again to rate.'); return; }
    setBusy(true); setError('');
    try {
      await saveMyRating(kind, itemId, title, user.id, user.companyId, value, comment);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your rating.');
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900">{saved ? 'Thanks for your rating!' : 'How was this? Your rating helps us improve the training.'}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} disabled={busy}
            onClick={() => { setStars(n); void save(n); }}
            className={`text-3xl leading-none transition hover:scale-110 ${n <= stars ? 'text-amber-500' : 'text-slate-300'}`}>★</button>
        ))}
        {stars > 0 && <span className="ml-2 text-sm font-semibold text-amber-800">{WORDS[stars]}</span>}
      </div>
      {stars > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={comment} onChange={(e) => { setComment(e.target.value); setSaved(false); }} maxLength={500} placeholder="Anything to add? (optional)"
            className="min-w-[200px] flex-1 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm" />
          <button type="button" disabled={busy || saved} onClick={() => void save(stars)} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50">{busy ? 'Saving…' : saved ? 'Saved ✓' : 'Save'}</button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
