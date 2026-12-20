// "Today's tasks" on the employee's home page: up to three small things to do today - read the next lesson, finish an
// assigned test, revise earlier mistakes, practise an AI answer. Ticks appear by themselves when the thing is done today.

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadDailyReading } from '../../services/dailyReading/dailyReadingService';
import type { DailyCourse, DailyReading } from '../../services/dailyReading/dailyReadingService';
import { loadMyAssessments } from '../../services/myAssessment/myAssessmentService';
import { loadRevisionCount } from '../../services/engagement/engagementService';
import type { MyEngagement } from '../../services/engagement/engagementService';
import { getPracticeSettings, listScenarios } from '../../repositories/practice/practiceRepository';
import { getCurrentUser } from '../../services/auth/session';
import { loadLearningSettings } from '../../services/learningSettings/learningSettingsService';
import type { LearningSettings } from '../../services/learningSettings/learningSettingsService';
import { ROUTES } from '../../constants/routes';
import RevisionModal from './RevisionModal';

interface Task { id: string; icon: string; title: string; detail: string; done: boolean; go: () => void; cta: string }

export default function TodayTasksCard({ courses, engagement, onChanged }: { courses: DailyCourse[]; engagement: MyEngagement | null; onChanged: () => void }) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<LearningSettings | null>(null);
  const [reading, setReading] = useState<DailyReading | null>(null);
  const [test, setTest] = useState<{ title: string } | null>(null);
  const [revisionCount, setRevisionCount] = useState(0);
  const [practice, setPractice] = useState(false);
  const [revising, setRevising] = useState(false);
  const [revisedNow, setRevisedNow] = useState(false);
  const [ready, setReady] = useState(false);
  const courseKey = courses.map((c) => `${c.enrollmentId}:${c.completionPercentage}`).join(',');

  useEffect(() => {
    let alive = true;
    const user = getCurrentUser();
    void (async () => {
      const s = await loadLearningSettings();
      if (!alive) return;
      setSettings(s);
      const [r, t, rc, pr] = await Promise.all([
        s.dailyCard ? loadDailyReading(courses).catch(() => null) : Promise.resolve(null),
        user ? loadMyAssessments(user.id).catch(() => []) : Promise.resolve([]),
        s.revision ? loadRevisionCount().catch(() => 0) : Promise.resolve(0),
        user ? getPracticeSettings(user.companyId).then(async (ps) => (ps.enabled ? (await listScenarios(user.companyId)).some((x) => x.active) : false)).catch(() => false) : Promise.resolve(false),
      ]);
      if (!alive) return;
      setReading(r);
      const open = t.find((a) => a.passed !== true && a.status !== 'completed' && a.attemptCount < a.maximumAttempts);
      setTest(open ? { title: open.assessmentTitle } : null);
      setRevisionCount(rc);
      setPractice(pr);
      setReady(true);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseKey]);

  if (!ready || !settings) return null;
  const kinds = engagement?.todayKinds ?? {};
  const readDone = (kinds.reading ?? 0) + (kinds.lesson ?? 0) > 0;

  const all: Task[] = [];
  if (settings.dailyCard && (reading || readDone)) {
    all.push({
      id: 'read', icon: '📖', title: reading ? `Read: ${reading.lessonTitle}` : 'Read a lesson', done: readDone,
      detail: reading ? [reading.minutes ? `${reading.minutes} min` : '', reading.courseName].filter(Boolean).join(' · ') : 'Done for today',
      cta: reading?.started ? 'Continue' : 'Start',
      go: () => {
        if (!reading) return;
        const q = new URLSearchParams({ lesson: reading.lessonId, ...(reading.partId ? { part: reading.partId } : {}) });
        navigate(`${ROUTES.COURSE_PLAYER.replace(':courseId', reading.enrollmentId)}?${q.toString()}`);
      },
    });
  }
  if (test || (kinds.test ?? 0) > 0) {
    all.push({ id: 'test', icon: '📝', title: test ? `Finish your test: ${test.title}` : 'Take a test', done: (kinds.test ?? 0) > 0, detail: test ? 'Assigned to you' : 'Done for today', cta: 'Open', go: () => navigate(ROUTES.MY_ASSESSMENTS) });
  }
  if (settings.revision && (revisionCount > 0 || revisedNow)) {
    all.push({ id: 'revise', icon: '🔁', title: revisionCount > 0 ? `Revise ${revisionCount} question${revisionCount === 1 ? '' : 's'} you missed` : 'Revise your mistakes', done: revisedNow && revisionCount === 0, detail: 'Short questions from your earlier tests', cta: 'Revise', go: () => setRevising(true) });
  }
  if (practice || (kinds.practice ?? 0) > 0) {
    all.push({ id: 'practice', icon: '🎯', title: 'Practise one customer answer', done: (kinds.practice ?? 0) > 0, detail: 'AI Practice gives you feedback', cta: 'Practise', go: () => navigate(ROUTES.PRACTICE) });
  }
  const tasks = all.slice(0, 3);
  if (tasks.length === 0) return null;
  const doneCount = tasks.filter((t) => t.done).length;

  return (
    <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm" aria-label="Today's tasks">
      <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3 text-white">
        <h3 className="text-sm font-black uppercase tracking-wide">✅ Today's tasks</h3>
        <span className="rounded-full bg-white/20 px-3 py-0.5 text-xs font-bold">{doneCount} of {tasks.length} done</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {tasks.map((t) => (
          <li key={t.id} className="flex items-center gap-3 px-5 py-3">
            <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold ${t.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 text-transparent'}`} aria-label={t.done ? 'Done' : 'Not done yet'}>✓</span>
            <div className="min-w-0 flex-1">
              <p className={`truncate text-sm font-semibold ${t.done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{t.icon} {t.title}</p>
              <p className="truncate text-xs text-slate-500">{t.detail}</p>
            </div>
            {!t.done && <button type="button" onClick={t.go} className="flex-shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-700 active:scale-95">{t.cta} →</button>}
          </li>
        ))}
      </ul>
      {revising && (
        <RevisionModal onClose={(n) => {
          setRevising(false);
          if (n > 0) { setRevisedNow(true); void loadRevisionCount().then(setRevisionCount).catch(() => undefined); }
          onChanged();
        }} />
      )}
    </section>
  );
}
