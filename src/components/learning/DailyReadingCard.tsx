// "Today's 5 minutes" on the employee's home page: one tap opens the next thing to read, no searching.

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import OwnerText from '../shared/OwnerText';
import { loadLearningSettings } from '../../services/learningSettings/learningSettingsService';
import { loadDailyReading } from '../../services/dailyReading/dailyReadingService';
import type { DailyCourse, DailyReading } from '../../services/dailyReading/dailyReadingService';
import { ROUTES } from '../../constants/routes';

export default function DailyReadingCard({ courses }: { courses: DailyCourse[] }) {
  const navigate = useNavigate();
  const [pick, setPick] = useState<DailyReading | null>(null);
  const key = courses.map((c) => `${c.enrollmentId}:${c.completionPercentage}`).join(',');

  useEffect(() => {
    let cancelled = false;
    void loadLearningSettings()
      .then((s) => (s.dailyCard ? loadDailyReading(courses) : null))
      .then((p) => { if (!cancelled) setPick(p); })
      .catch((e: unknown) => console.warn('[dailyReading]', e));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!pick) return null;

  function openIt() {
    const query = new URLSearchParams({ lesson: pick!.lessonId, ...(pick!.partId ? { part: pick!.partId } : {}) });
    navigate(`${ROUTES.COURSE_PLAYER.replace(':courseId', pick!.enrollmentId)}?${query.toString()}`);
  }

  return (
    <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-5 text-white shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-100">⏱ <OwnerText textKey="daily_card_title" /></h3>
          <p className="mt-1 truncate text-lg font-black leading-snug">{pick.lessonTitle}</p>
          <p className="mt-0.5 text-sm text-indigo-100">
            {[pick.partLabel, pick.minutes ? `${pick.minutes} min` : '', pick.courseName].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button type="button" onClick={openIt} className="w-full rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50 active:scale-95 sm:w-auto">
          {pick.started ? 'Continue reading →' : 'Start now →'}
        </button>
      </div>
    </section>
  );
}
