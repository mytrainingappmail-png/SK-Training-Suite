// "My streak" on the employee's home page: days in a row with some learning, the last 7 days, and the badges earned so far.
// Everything is worked out from what the employee really did (nothing to switch on per person); the owner can switch the
// whole card off per company in Company Controls.

import { useState } from 'react';
import WhatsAppShareButton from '../shared/WhatsAppShareButton';
import { lastSevenDays, weekdayShort } from '../../services/engagement/streakMath';
import type { MyEngagement } from '../../services/engagement/engagementService';

export default function StreakCard({ data }: { data: MyEngagement }) {
  const [showBadges, setShowBadges] = useState(false);
  const { stats, badges, days, today } = data;
  const week = lastSevenDays(days, today);
  const earned = badges.filter((b) => b.earned);
  const next = badges.filter((b) => !b.earned).sort((a, b) => b.pct - a.pct)[0];

  const headline = stats.current === 0
    ? 'Start your streak today'
    : `${stats.current}-day streak`;
  const sub = stats.current === 0
    ? 'Read a lesson, take a test or do a practice answer - one small thing is enough.'
    : stats.activeToday
      ? 'Done for today - come back tomorrow to keep it going.'
      : 'Learn something today to keep your streak alive.';

  return (
    <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 p-5 text-white shadow-md" aria-label="My learning streak">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-4xl" aria-hidden="true">{stats.current > 0 ? '🔥' : '🌱'}</span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-orange-100">My streak</p>
            <p className="text-xl font-black leading-tight">{headline}</p>
            <p className="text-sm text-orange-50">{sub}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-center">
          <div><p className="text-2xl font-black">{stats.best}</p><p className="text-[11px] font-semibold uppercase text-orange-100">Best</p></div>
          <div><p className="text-2xl font-black">{stats.totalDays}</p><p className="text-[11px] font-semibold uppercase text-orange-100">Days learned</p></div>
          <div><p className="text-2xl font-black">{earned.length}</p><p className="text-[11px] font-semibold uppercase text-orange-100">Badges</p></div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1.5 sm:gap-2" role="list" aria-label="Last 7 days">
        {week.map((d) => (
          <div key={d.day} role="listitem" className="flex flex-1 flex-col items-center gap-1" title={`${d.day}${d.active ? ' - learned' : ''}`}>
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold sm:h-9 sm:w-9 ${d.active ? 'bg-white text-orange-600' : d.isToday ? 'bg-white/20 ring-2 ring-white/70' : 'bg-white/15 text-white/60'}`}>
              {d.active ? '✓' : ''}
            </span>
            <span className={`text-[11px] font-semibold ${d.isToday ? 'text-white' : 'text-orange-100'}`}>{d.isToday ? 'Today' : weekdayShort(d.day)}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setShowBadges((v) => !v)} aria-expanded={showBadges}
          className="rounded-xl bg-white/20 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/30">
          🏅 {showBadges ? 'Hide badges' : 'My badges'}
        </button>
        {next && <span className="text-xs text-orange-50">Next: {next.icon} {next.title} - {next.how.toLowerCase()} ({next.pct}%)</span>}
        {stats.current >= 3 && (
          <WhatsAppShareButton className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-orange-600 shadow-sm transition hover:bg-orange-50"
            label="Share my streak" text={`I am on a ${stats.current}-day learning streak! 🔥`} />
        )}
      </div>

      {showBadges && (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {badges.map((b) => (
            <li key={b.id} className={`rounded-xl p-3 ${b.earned ? 'bg-white text-slate-800' : 'bg-white/10 text-white'}`}>
              <p className={`text-2xl ${b.earned ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">{b.icon}</p>
              <p className="text-sm font-bold leading-tight">{b.title}</p>
              <p className={`text-xs ${b.earned ? 'text-slate-500' : 'text-orange-100'}`}>{b.earned ? 'Earned' : `${b.how} (${b.pct}%)`}</p>
              {b.earned && (
                <a className="mt-1 inline-block text-xs font-bold text-emerald-700 hover:underline" target="_blank" rel="noreferrer"
                  href={`https://wa.me/?text=${encodeURIComponent(`I earned the "${b.title}" badge! ${b.icon}`)}`}>💬 Share</a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
