// src/components/learning/CoursePlayer.tsx
//
// Professional Training App Learning Workspace. Reuses the existing
// coursePlayerService (loadCoursePlayer / completeLesson) and session
// service exactly as before — no repository, service, database, or
// authentication changes. All new capabilities (resume point, module
// completion, YouTube embedding, download button, assignment/quiz launch)
// are computed client-side from the data this service already returns.

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCoursePlayer, loadCoursePlayerPreview, completeLesson, loadPassedAssessmentIds, loadTakeableAssessmentIds } from '../../services/coursePlayer/coursePlayerService';
import { FINAL_TEST_ORDER, testPending } from '../../utils/courseTestRules';
import { getCurrentUser }                   from '../../services/auth/session';
import { loadCompany }                      from '../../services/company/companyService';
import ThumbnailCard from '../shared/ThumbnailCard';
import CardPagination from '../shared/CardPagination';
import AssessmentPlayer from '../assessment/AssessmentPlayer';
import ContentWatermark, { noCopyProps } from '../shared/ContentWatermark';
import { videoEmbed } from '../../utils/videoLinks';
import TranslatableHtml from '../shared/TranslatableHtml';
import PartsReader from '../shared/PartsReader';
import SummaryPanel from '../shared/SummaryPanel';
import RatingPrompt from './RatingPrompt';
import { resolveParts } from '../../types/sectionParts';
import type {
  CoursePlayerData,
  CoursePlayerModule,
  CoursePlayerLesson,
  CoursePlayerResource,
} from '../../types/coursePlayer';

// ─────────────────────────────────────────────────────────────────────────────
// Props
// ─────────────────────────────────────────────────────────────────────────────

interface CoursePlayerProps {
  /** Not used in preview mode. */
  enrollmentId:        string;
  /** Preview as an employee (owner / admin screens): the same screens, read from the course itself, nothing is recorded.
   *  startModuleId opens straight on that chapter's lessons; unlockAll ignores the "finish this first" locks. */
  preview?:            { courseId: string; startModuleId?: string; startLessonId?: string; unlockAll?: boolean };
  /** Open straight on this lesson (and part) - the home page's "Today's 5 minutes" card. */
  startAt?:            { lessonId: string; partId?: string };
  onBack?:             () => void;
  onLaunchAssignment?: (lesson: CoursePlayerLesson) => void;
  onLaunchQuiz?:       (lesson: CoursePlayerLesson) => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────────────────────

function ProgressBar({ value }: { value: number }) {
  const pct    = Math.min(100, Math.max(0, value));
  const colour = pct >= 75 ? 'bg-emerald-500' : pct >= 40 ? 'bg-yellow-400' : 'bg-rose-400';
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full transition-all duration-500 ${colour}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-9 text-right text-xs font-bold text-slate-700">{pct}%</span>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-16 text-center text-slate-400">
      <svg className="mb-4 h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
      </svg>
      <p className="font-medium">{text}</p>
    </div>
  );
}

/** The course's final test: the quiz lesson the course editor puts at the very end (display order 1000+). It is shown as its own
 *  card after the chapters, comes last in the lesson order, and never acts as a chapter's test. */
function isFinalTestLesson(l: CoursePlayerLesson): boolean {
  return l.lessonType === 'quiz' && l.displayOrder >= FINAL_TEST_ORDER;
}
/** A chapter's own lessons, without the final test. */
function chapterLessons(mod: CoursePlayerModule): CoursePlayerLesson[] {
  return mod.lessons.filter((l) => !isFinalTestLesson(l));
}

function OrderPill({ order }: { order: number }) {
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-[11px] font-bold text-white">
      {order}
    </span>
  );
}

function CompletedPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
      <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
      </svg>
      Done
    </span>
  );
}

function LockedPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
      <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
      </svg>
      Locked
    </span>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-4 p-6">
      <div className="h-10 w-2/3 rounded-xl bg-slate-100" />
      <div className="h-4 w-1/3 rounded bg-slate-100" />
      <div className="mt-6 grid grid-cols-3 gap-4">
        <div className="col-span-1 space-y-3">
          {[1,2,3,4].map((i) => <div key={i} className="h-12 rounded-xl bg-slate-100" />)}
        </div>
        <div className="col-span-2 h-64 rounded-2xl bg-slate-100" />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Lesson type icon
// ─────────────────────────────────────────────────────────────────────────────

function LessonIcon({ type }: { type: string }) {
  if (type === 'video') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
      </svg>
    );
  }
  if (type === 'document' || type === 'text') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
      </svg>
    );
  }
  if (type === 'scorm') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 0 0 3 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 0 0 5.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 0 0 9.568 3Z" />
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Resource renderer
// ─────────────────────────────────────────────────────────────────────────────

function ResourceItem({ resource }: { resource: CoursePlayerResource }) {
  const typeLabel: Record<string, string> = {
    pdf:   'PDF',
    video: 'Video',
    image: 'Image',
    zip:   'Archive',
    other: 'File',
  };

  const iconColour: Record<string, string> = {
    pdf:   'text-red-500',
    video: 'text-blue-500',
    image: 'text-violet-500',
    zip:   'text-amber-500',
    other: 'text-slate-500',
  };

  // a video plays here instead of opening another window (a Drive link only when it was added as a video)
  const video = videoEmbed(resource.fileUrl);
  if (video && (video.provider !== 'drive' || resource.resourceType === 'video')) {
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 p-3">
        <p className="text-sm font-medium text-slate-800">{resource.resourceTitle}</p>
        {resource.description && <p className="text-xs text-slate-500">{resource.description}</p>}
        <div className="video-link-player !my-0">
          {video.kind === 'file'
            ? <video controls controlsList="nodownload" playsInline preload="metadata" onContextMenu={(e) => e.preventDefault()} src={video.src} />
            : <iframe src={video.src} title={resource.resourceTitle} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />}
        </div>
      </div>
    );
  }

  return (
    <a
      href={resource.fileUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:bg-slate-50"
    >
      <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold ${iconColour[resource.resourceType] ?? 'text-slate-500'}`}>
        {typeLabel[resource.resourceType] ?? 'FILE'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{resource.resourceTitle}</p>
        {resource.description && (
          <p className="truncate text-xs text-slate-500">{resource.description}</p>
        )}
      </div>
      {resource.downloadable && (
        <svg className="h-4 w-4 flex-shrink-0 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
        </svg>
      )}
    </a>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Lesson content area
// ─────────────────────────────────────────────────────────────────────────────

function LessonContent({
  lesson, onLaunchAssignment, onLaunchQuiz, watermarkEnabled, watermarkText, watermarkOrientation, watermarkOpacity, noCopy, endSlot, endUnlocked, recordReading, initialPartId, finishAction,
}: {
  lesson: CoursePlayerLesson;
  onLaunchAssignment?: (lesson: CoursePlayerLesson) => void;
  onLaunchQuiz?:       (lesson: CoursePlayerLesson) => void;
  /** Platform-operator-only course setting — only ever true/non-empty for
   * written/text lessons, never applied to video. */
  watermarkEnabled?: boolean;
  watermarkText?:    string;
  watermarkOrientation?: 'horizontal' | 'vertical' | 'diagonal';
  watermarkOpacity?: number;
  noCopy?: boolean;
  /** Shown after the last part of a lesson split into parts (its FAQ and test). */
  endSlot?: React.ReactNode;
  /** Show the end slot without having to open every part (e.g. the lesson's test was already passed). */
  endUnlocked?: boolean;
  /** Remember which parts were read (not in a preview). */
  recordReading?: boolean;
  initialPartId?: string;
  finishAction?: { label: string; onClick: () => void };
}) {
  const readableParts = lesson.lessonType === 'text' ? resolveParts(lesson.content, lesson.parts) : [];
  const primaryDownload = lesson.resources.find((r) => r.downloadable) ?? null;
  const embed = lesson.lessonType === 'video' ? videoEmbed(lesson.videoUrl) : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">{lesson.lessonTitle}</h2>
        <p className="mt-1 text-sm text-slate-500 capitalize">{lesson.lessonType} · {lesson.durationMinutes} min</p>
      </div>

      {/* Video — embedded YouTube iframe or native player */}
      {lesson.lessonType === 'video' && lesson.videoUrl && (
        <div className="overflow-hidden rounded-2xl bg-black shadow-md">
          {embed?.kind === 'frame' ? (
            <iframe
              key={lesson.id}
              className="aspect-video w-full"
              src={embed.src}
              title={lesson.lessonTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video key={lesson.id} className="h-auto w-full max-h-[420px]" controls controlsList="nodownload" onContextMenu={(e) => e.preventDefault()} src={lesson.videoUrl}>
              Your browser does not support video playback.
            </video>
          )}
        </div>
      )}

      {/* Text / Reading Material content */}
      {readableParts.length > 0 && (
        <PartsReader
          key={lesson.id}
          parts={readableParts}
          progressKey={recordReading ? `lesson:${lesson.id}` : undefined}
          minutes={lesson.durationMinutes || undefined}
          initialPartId={initialPartId}
          finishAction={finishAction}
          watermark={{ enabled: !!watermarkEnabled, text: watermarkText ?? '', orientation: watermarkOrientation ?? 'diagonal', opacity: watermarkOpacity ?? 8 }}
          noCopy={!!noCopy}
          endSlot={endSlot}
          endUnlocked={endUnlocked}
        />
      )}
      {readableParts.length === 0 && lesson.lessonType === 'text' && lesson.content && <SummaryPanel html={lesson.content} />}
      {readableParts.length === 0 && (lesson.lessonType === 'text' || lesson.lessonType === 'document') && lesson.content && (
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          {/* Watermark only ever applies to written/text lessons, never a
              'document' (downloadable-file) lesson or video. */}
          {lesson.lessonType === 'text' && (
            <ContentWatermark config={{ enabled: !!watermarkEnabled, text: watermarkText ?? '', orientation: watermarkOrientation ?? 'diagonal', opacity: watermarkOpacity ?? 8 }} />
          )}
          <TranslatableHtml
            className="prose prose-slate relative max-w-none p-6 text-sm leading-relaxed text-slate-700"
            html={lesson.content}
            {...(lesson.lessonType === 'text' ? noCopyProps(!!noCopy) : {})}
          />
        </div>
      )}

      {/* Reading Material download button */}
      {lesson.lessonType === 'document' && primaryDownload && (
        <a
          href={primaryDownload.fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-yellow-400 active:scale-95"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          {primaryDownload.resourceTitle || 'Download Reading Material'}
        </a>
      )}

      {/* Assignment launch (scorm lessons are used for assignment launch) */}
      {lesson.lessonType === 'scorm' && (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-slate-200 py-16 text-center text-slate-500">
          <svg className="h-10 w-10 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
          </svg>
          <p className="font-medium text-slate-700">This lesson is an assignment.</p>
          <button
            onClick={() => onLaunchAssignment?.(lesson)}
            className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-6 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-yellow-400 active:scale-95"
          >
            Launch Assignment
          </button>
        </div>
      )}

      {/* Quiz launch */}
      {lesson.lessonType === 'quiz' && (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-slate-200 py-16 text-center text-slate-500">
          <svg className="h-10 w-10 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 17.25h.008v.008H12v-.008Z" />
          </svg>
          <p className="font-medium text-slate-700">This lesson is a quiz.</p>
          <button
            onClick={() => onLaunchQuiz?.(lesson)}
            className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-6 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-yellow-400 active:scale-95"
          >
            Launch Quiz
          </button>
        </div>
      )}

      {/* Resources */}
      {lesson.resources.length > 0 && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Resources</h3>
          <div className="space-y-2">
            {lesson.resources.map((r) => (
              <ResourceItem key={r.id} resource={r} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CoursePlayer
// ─────────────────────────────────────────────────────────────────────────────

function CoursePlayer({ enrollmentId, preview, startAt, onBack, onLaunchAssignment, onLaunchQuiz }: CoursePlayerProps) {
  const user = getCurrentUser();
  const startDone = useRef(false);

  const [data,           setData]           = useState<CoursePlayerData | null>(null);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState('');
  const [view,           setView]           = useState<'modules' | 'lessons' | 'lesson'>('modules');
  const [selectedModule, setSelectedModule] = useState<CoursePlayerModule | null>(null);
  const [activeLesson,   setActiveLesson]   = useState<CoursePlayerLesson | null>(null);
  const [completing,     setCompleting]     = useState(false);
  const [localPct,       setLocalPct]       = useState(0);
  const [toast,          setToast]          = useState('');
  const [cardsPerPage,   setCardsPerPage]   = useState(12);
  const [modulesPage,    setModulesPage]    = useState(0);
  const [lessonsPage,    setLessonsPage]    = useState(0);
  const [passedAssessmentIds, setPassedAssessmentIds] = useState<Set<string>>(new Set());
  const [activeQuizLesson, setActiveQuizLesson]        = useState<CoursePlayerLesson | null>(null);
  // tests that can really be taken (switched on, with questions); null until known
  const [takeableIds, setTakeableIds] = useState<Set<string> | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadCompany()
      .then((c) => setCardsPerPage(c?.cards_per_page || 12))
      .catch(() => setCardsPerPage(12));
  }, []);

  function showToast(message: string) {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2500);
  }

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // flat ordered lesson list
  const allLessons: CoursePlayerLesson[] = data
    ? [...data.course.modules.flatMap((m) => chapterLessons(m)), ...data.course.modules.flatMap((m) => m.lessons.filter(isFinalTestLesson))]
    : [];
  // the final test and the chapter it is stored in (shown as its own card after the chapters)
  const finalTest = data
    ? data.course.modules.flatMap((m) => m.lessons.filter(isFinalTestLesson).map((lesson) => ({ mod: m, lesson })))[0] ?? null
    : null;
  // chapters to show as cards: one that only holds the final test is not a chapter
  const chapterModules = data ? data.course.modules.filter((m) => chapterLessons(m).length > 0 || m.lessons.length === 0) : [];

  const currentIndex   = activeLesson ? allLessons.findIndex((l) => l.id === activeLesson.id) : -1;
  const hasPrev         = currentIndex > 0;
  const hasNext         = currentIndex < allLessons.length - 1;
  const completedCount  = allLessons.filter((l) => l.completed).length;

  // A lesson (not a quiz lesson) that carries its own test: the learner reads, then starts it right there.
  const lessonOwnTestId = activeLesson && activeLesson.lessonType !== 'quiz' ? activeLesson.assessmentId : null;
  const lessonOwnTestPassed = !!lessonOwnTestId && passedAssessmentIds.has(lessonOwnTestId);
  const lessonOwnTestBlocks = !!lessonOwnTestId && !!activeLesson?.testRequired && !lessonOwnTestPassed
    && (!takeableIds || takeableIds.has(lessonOwnTestId)); // an empty test cannot be taken, so it cannot hold anyone
  // the live "completed" flag (activeLesson is only a snapshot taken when the lesson was opened)
  const activeLessonDone = activeLesson ? (allLessons.find((l) => l.id === activeLesson.id)?.completed ?? activeLesson.completed) : false;

  // "Lock the next lesson until the test is passed" (course test rules): the first earlier lesson still waiting for its test
  const lockByTests = !!data?.course.testCompulsoryAfterModule;
  const pendingTest = (l: CoursePlayerLesson) => testPending(l, passedAssessmentIds, takeableIds);
  const firstPending = (list: CoursePlayerLesson[]) => (lockByTests ? list.find(pendingTest) ?? null : null);

  const nextLessonForGate = hasNext ? allLessons[currentIndex + 1] : null;
  const nextLessonLocked  = !!nextLessonForGate && isLessonLocked(nextLessonForGate);
  const nextLockedReason  = !nextLessonLocked
    ? ''
    : data?.course.requireCompletionBeforeNext && activeLesson && !activeLesson.completed
      ? (lessonOwnTestBlocks ? 'Pass the test on this lesson to continue.' : 'Mark this page complete to continue.')
      : firstPending(allLessons.slice(0, currentIndex + 1))
        ? `Pass the test of “${firstPending(allLessons.slice(0, currentIndex + 1))!.lessonTitle}” to continue.`
        : 'Pass this module\'s test to continue.';

  // the lesson's questions & answers and its own test: below the lesson (or after the last part of a lesson split into parts)
  const lessonHasParts = !!activeLesson && activeLesson.lessonType === 'text' && resolveParts(activeLesson.content, activeLesson.parts).length > 0;
  const lessonExtrasNode = activeLesson ? (
    <>
      {activeLesson.lessonType !== 'quiz' && activeLesson.faqItems.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-bold text-slate-800">Questions &amp; answers</h3>
          <div className="space-y-2">
            {activeLesson.faqItems.map((f, i) => (
              <details key={i} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
                <summary className="cursor-pointer font-semibold text-slate-800">{f.question}</summary>
                <p className="mt-2 text-slate-600">{f.answer}</p>
              </details>
            ))}
          </div>
        </div>
      )}

      {lessonOwnTestId && (
        <div className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 sm:p-5 ${lessonOwnTestPassed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <div className="min-w-0">
            <p className={`text-sm font-bold ${lessonOwnTestPassed ? 'text-emerald-900' : 'text-amber-900'}`}>{lessonOwnTestPassed ? '✓ Test passed — well done!' : '📝 Test on this lesson'}</p>
            <p className={`mt-0.5 text-xs ${lessonOwnTestPassed ? 'text-emerald-700' : 'text-amber-800'}`}>
              {lessonOwnTestPassed ? 'You can take it again if you want to improve your score.' : activeLesson.testRequired ? 'Go through the lesson above, then start the test. You need to pass it to finish this lesson.' : 'Go through the lesson above, then start the test whenever you are ready.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleLaunchQuiz(activeLesson)}
            className={`flex-shrink-0 rounded-xl px-5 py-2.5 text-sm font-bold shadow-sm transition active:scale-95 ${lessonOwnTestPassed ? 'border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50' : 'bg-amber-500 text-white hover:bg-amber-600'}`}
          >
            {lessonOwnTestPassed ? 'Take again' : 'Start Test'}
          </button>
        </div>
      )}
    </>
  ) : null;

  // Resume Learning — first incomplete lesson in order, or the last lesson
  // if everything is already complete.
  const resumeLesson = useMemo(() => {
    if (allLessons.length === 0) return null;
    return allLessons.find((l) => !l.completed) ?? allLessons[allLessons.length - 1];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function moduleCompleted(mod: CoursePlayerModule): boolean {
    const own = chapterLessons(mod);
    if (own.length === 0) return mod.lessons.length > 0; // holds only the final test: nothing of its own to finish
    return own.every((l) => l.completed);
  }

  useEffect(() => {
    if (!user?.id && !preview) {
      setError('No active session.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    (preview ? loadCoursePlayerPreview(preview.courseId) : loadCoursePlayer(enrollmentId, user!.id))
      .then((d) => {
        setData(d);
        if (preview?.startLessonId) {
          const mod = d.course.modules.find((m) => m.lessons.some((l) => l.id === preview.startLessonId));
          const les = mod?.lessons.find((l) => l.id === preview.startLessonId);
          if (mod && les) { setSelectedModule(mod); setActiveLesson(les); setView('lesson'); }
        } else if (preview?.startModuleId) {
          const start = d.course.modules.find((m) => m.id === preview.startModuleId);
          // a module with only one lesson opens that lesson straight away (the same as pressing its card)
          if (start?.lessons.length === 1) { setSelectedModule(start); setActiveLesson(start.lessons[0]); setView('lesson'); }
          else if (start) { setSelectedModule(start); setView('lessons'); }
        }
        setLocalPct(d.enrollment.completionPercentage);
        // Land on the Modules grid by default — "Continue Learning"
        // below jumps straight into the resume lesson for anyone who
        // just wants to pick up where they left off.
        const assessmentIds = d.course.modules
          .flatMap((m) => m.lessons)
          .map((l) => l.assessmentId)
          .filter((id): id is string => !!id);
        setTakeableIds(null);
        if (d.course.testCompulsoryAfterModule) {
          loadTakeableAssessmentIds(assessmentIds)
            .then(setTakeableIds)
            .catch((err: unknown) => console.error(err));
        }
        if (assessmentIds.length > 0 && user?.id && !preview) {
          loadPassedAssessmentIds(user.id, assessmentIds)
            .then(setPassedAssessmentIds)
            .catch((err: unknown) => console.error(err));
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load course.');
        console.error(err);
      })
      .finally(() => setLoading(false));
  }, [enrollmentId, user?.id, preview?.courseId, preview?.startModuleId, preview?.startLessonId]);

  // A module's test is "passed" if it has no quiz lesson at all (nothing to
  // gate on), or its quiz lesson's assessment has been passed at least once.
  function moduleQuizLesson(mod: CoursePlayerModule): CoursePlayerLesson | null {
    return mod.lessons.find((l) => l.lessonType === 'quiz' && l.assessmentId && !isFinalTestLesson(l)) ?? null;
  }

  // Is passing this module's test needed before moving on? Either the whole course says so, or this one test is
  // switched to "must pass" by the admin.
  function moduleTestRequired(mod: CoursePlayerModule): boolean {
    return !!data?.course.testCompulsoryAfterModule || !!moduleQuizLesson(mod)?.assessmentMustPass;
  }

  function moduleTestPassed(mod: CoursePlayerModule): boolean {
    const quiz = moduleQuizLesson(mod);
    if (!quiz || !quiz.assessmentId) return true;
    if (takeableIds && !takeableIds.has(quiz.assessmentId)) return true; // nobody could take it
    return passedAssessmentIds.has(quiz.assessmentId);
  }

  // Whether `lesson` is reachable yet, given the course's two optional
  // gates. Back navigation is never affected by this — only forward access.
  function isLessonLocked(lesson: CoursePlayerLesson): boolean {
    if (!data || preview?.unlockAll) return false;
    const idx = allLessons.findIndex((l) => l.id === lesson.id);
    if (idx <= 0) return false;

    if (data.course.requireCompletionBeforeNext) {
      if (allLessons.slice(0, idx).some((l) => !l.completed)) return true;
    }

    if (firstPending(allLessons.slice(0, idx))) return true;

    {
      // the final test comes after every chapter, whichever chapter it happens to be stored in
      const lessonModuleIdx = isFinalTestLesson(lesson) ? data.course.modules.length : data.course.modules.findIndex((m) => m.lessons.some((l) => l.id === lesson.id));
      for (let i = 0; i < lessonModuleIdx; i++) {
        if (moduleTestRequired(data.course.modules[i]) && !moduleTestPassed(data.course.modules[i])) return true;
      }
    }

    return false;
  }

  // Whether the whole module is done enough (per the active gates) to move
  // on to the next module.
  function canAdvanceFromModule(mod: CoursePlayerModule): boolean {
    if (!data) return true;
    if (data.course.requireCompletionBeforeNext && !moduleCompleted(mod)) return false;
    if (moduleTestRequired(mod) && !moduleTestPassed(mod)) return false;
    if (firstPending(chapterLessons(mod))) return false;
    return true;
  }

  // Whether `mod` itself is reachable yet — true only when some earlier
  // module hasn't cleared the active gates.
  function isModuleLocked(mod: CoursePlayerModule): boolean {
    if (!data || preview?.unlockAll) return false;
    const idx = data.course.modules.findIndex((m) => m.id === mod.id);
    if (idx <= 0) return false;
    for (let i = 0; i < idx; i++) {
      if (!canAdvanceFromModule(data.course.modules[i])) return true;
    }
    return false;
  }

  function selectLesson(mod: CoursePlayerModule, lesson: CoursePlayerLesson) {
    setSelectedModule(mod);
    setActiveLesson(lesson);
    setView('lesson');
  }

  // Opening a module: with only one lesson inside, a screen holding a single card is just an extra tap - go straight to the
  // lesson. (A locked lesson still shows on the lessons screen, so the employee sees why it cannot be opened.)
  function openModule(mod: CoursePlayerModule) {
    const own = chapterLessons(mod);
    const only = own.length === 1 ? own[0] : null;
    if (only && !isLessonLocked(only)) { selectLesson(mod, only); return; }
    setSelectedModule(mod);
    setLessonsPage(0);
    setView('lessons');
  }

  // Opened from the home page card: go straight to that lesson once it is known to be unlocked (a passed test may arrive a
  // moment after the course). If the person has already moved somewhere else, leave them there.
  useEffect(() => {
    if (!startAt || startDone.current || !data || view !== 'modules') return;
    const mod = data.course.modules.find((m) => m.lessons.some((l) => l.id === startAt.lessonId));
    const lesson = mod?.lessons.find((l) => l.id === startAt.lessonId);
    if (!mod || !lesson || isLessonLocked(lesson)) return;
    startDone.current = true;
    selectLesson(mod, lesson);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, passedAssessmentIds, view]);

  function nextModuleAfter(mod: CoursePlayerModule): CoursePlayerModule | null {
    if (!data) return null;
    const idx = data.course.modules.findIndex((m) => m.id === mod.id);
    return idx >= 0 && idx < data.course.modules.length - 1 ? data.course.modules[idx + 1] : null;
  }

  function goPrev() {
    if (!hasPrev || !data) return;
    const prev = allLessons[currentIndex - 1];
    const mod  = data.course.modules.find((m) => m.lessons.some((l) => l.id === prev.id));
    if (mod) selectLesson(mod, prev);
  }

  // Note: deliberately doesn't re-check isLessonLocked here — the Next
  // button (its only normal caller) is already disabled while locked, and
  // handleMarkComplete (which also calls this right after marking the
  // current lesson complete) does its own gate check against the
  // just-updated completion state instead of this stale render's data.
  function goNext() {
    if (!hasNext || !data) return;
    const next = allLessons[currentIndex + 1];
    const mod  = data.course.modules.find((m) => m.lessons.some((l) => l.id === next.id));
    if (mod) selectLesson(mod, next);
  }

  function handleContinueLearning() {
    if (!resumeLesson || !data) return;
    // never jumps past a locked lesson: goes to the test that is holding it instead
    const target = (isLessonLocked(resumeLesson) && firstPending(allLessons)) || resumeLesson;
    const mod = data.course.modules.find((m) => m.lessons.some((l) => l.id === target.id));
    if (mod) selectLesson(mod, target);
  }

  function handleLaunchAssignment(lesson: CoursePlayerLesson) {
    if (onLaunchAssignment) {
      onLaunchAssignment(lesson);
    } else {
      showToast('Assignment launch is handled by your training administrator.');
    }
  }

  function handleLaunchQuiz(lesson: CoursePlayerLesson) {
    if (preview) { showToast('Preview: the employee takes the test here. Nothing is recorded.'); return; }
    if (lesson.assessmentId) {
      setActiveQuizLesson(lesson);
    } else if (onLaunchQuiz) {
      onLaunchQuiz(lesson);
    } else {
      showToast('Quiz launch is handled by your training administrator.');
    }
  }

  async function handleQuizFinished() {
    const quizLesson = activeQuizLesson;
    setActiveQuizLesson(null);
    if (!quizLesson || !user?.id || !data) return;

    const { assessmentId } = quizLesson;
    if (!assessmentId) return;

    const passed = await loadPassedAssessmentIds(user.id, [assessmentId]);
    setPassedAssessmentIds((prev) => new Set([...prev, ...passed]));

    // A passed test also marks its lesson complete, so it satisfies the
    // "complete before next" gate without a separate manual step.
    if (passed.has(assessmentId) && !quizLesson.completed) {
      try {
        const pct = await completeLesson(enrollmentId, quizLesson.id, user.companyId, allLessons.length, completedCount);
        setLocalPct(pct);
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            course: {
              ...prev.course,
              modules: prev.course.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) => (l.id === quizLesson.id ? { ...l, completed: true } : l)),
              })),
            },
          };
        });
      } catch (err) {
        console.error(err);
      }
    }
  }

  async function handleMarkComplete() {
    if (!activeLesson || !data || (!user?.id && !preview) || completing) return;
    setCompleting(true);
    try {
      // in a preview nothing is written: only the screen moves on, as it would for an employee
      const pct = preview
        ? Math.round((Math.min(completedCount + 1, allLessons.length) / Math.max(1, allLessons.length)) * 100)
        : await completeLesson(
            enrollmentId,
            activeLesson.id,
            user!.companyId,
            allLessons.length,
            completedCount,
          );
      setLocalPct(pct);
      // mark lesson completed locally
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          course: {
            ...prev.course,
            modules: prev.course.modules.map((m) => ({
              ...m,
              lessons: m.lessons.map((l) =>
                l.id === activeLesson.id ? { ...l, completed: true } : l
              ),
            })),
          },
        };
      });
      showToast('Page marked complete');
      // The lesson just completed satisfies the "complete before next" gate
      // for the immediate next lesson by definition — only the module-test
      // gate (crossing into a module whose predecessor's test isn't passed
      // yet) can still block auto-advancing here.
      const next = hasNext ? allLessons[currentIndex + 1] : null;
      if (next) {
        const currentModule = data.course.modules.find((m) => m.lessons.some((l) => l.id === activeLesson.id));
        const nextModule    = data.course.modules.find((m) => m.lessons.some((l) => l.id === next.id));
        const crossingModule = !!currentModule && !!nextModule && currentModule.id !== nextModule.id;
        const waiting = firstPending(allLessons.slice(0, currentIndex + 1));
        const blockedByTest = crossingModule && currentModule && moduleTestRequired(currentModule) && !moduleTestPassed(currentModule);
        if (waiting) showToast(`Pass the test of “${waiting.lessonTitle}” to continue.`);
        else if (!blockedByTest) goNext();
        else showToast('Pass this module\'s test to continue.');
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to save progress');
    } finally {
      setCompleting(false);
    }
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) return <Skeleton />;

  // ── Error ──────────────────────────────────────────────────────────────────
  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        <p className="font-semibold">Failed to load course</p>
        <p className="mt-1">{error}</p>
        {onBack && (
          <button onClick={onBack} className="mt-4 rounded-xl border border-red-300 px-4 py-2 text-sm font-medium hover:bg-red-100">
            ← Back
          </button>
        )}
      </div>
    );
  }

  // ── Empty ──────────────────────────────────────────────────────────────────
  if (!data) return null;

  const { course, enrollment } = data;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100">

      {/* ── Course header ───────────────────────────────────────────────────── */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-white shadow-md"
        style={{ background: 'linear-gradient(135deg,#0F172A 0%,#1E293B 100%)' }}
      >
        <div className="flex min-w-0 items-center gap-4">
          {onBack && (
            <button
              onClick={onBack}
              className="flex-shrink-0 rounded-xl border border-white/20 p-2 transition hover:bg-white/10"
              aria-label="Back"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
              </svg>
            </button>
          )}
          {course.thumbnail && (
            <img src={course.thumbnail} alt="" className="h-10 w-10 flex-shrink-0 rounded-lg object-cover" />
          )}
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight">{course.courseName}</p>
            <p className="text-xs text-slate-400 capitalize">{course.level} · {course.durationHours}h</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {resumeLesson && activeLesson?.id !== resumeLesson.id && (
            <button
              onClick={handleContinueLearning}
              className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-yellow-400 active:scale-95"
            >
              Continue Learning
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
            </button>
          )}
          <div className="w-40 sm:w-44">
            <ProgressBar value={localPct} />
          </div>
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      <div className="relative flex flex-1 overflow-hidden">

        {/* Main content */}
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">

            {/* ── Level 1: Modules grid, scoped to this course only ── */}
            {view === 'modules' && (
              <>
                {/* the course editor's description box saves the short description; the long one is from the older course form */}
                {(course.fullDescription || course.shortDescription) && (
                  <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">About this course</h3>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{course.fullDescription || course.shortDescription}</p>
                  </div>
                )}
                <h2 className="mb-4 text-lg font-bold text-slate-800">Modules</h2>
                {chapterModules.length === 0 ? (
                  <EmptyState text="No modules available for this course yet." />
                ) : (
                  <>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {chapterModules.slice(modulesPage * cardsPerPage, (modulesPage + 1) * cardsPerPage).map((mod) => {
                      const isModuleComplete = moduleCompleted(mod);
                      const locked = isModuleLocked(mod);
                      // the time on the card is what the lessons inside add up to (the module's own figure was often left at 1)
                      const own = chapterLessons(mod);
                      const minutes = own.reduce((sum, l) => sum + (l.durationMinutes || 0), 0) || mod.estimatedMinutes;
                      return (
                        <ThumbnailCard
                          key={mod.id}
                          title={mod.moduleName}
                          subtitle={`${own.length} lesson${own.length === 1 ? '' : 's'} · ${minutes} min`}
                          thumbnailUrl={mod.thumbnail}
                          cornerTag={<OrderPill order={mod.moduleOrder} />}
                          badge={locked ? <LockedPill /> : isModuleComplete ? <CompletedPill /> : undefined}
                          disabled={locked}
                          onClick={() => openModule(mod)}
                        />
                      );
                    })}
                  </div>
                  <CardPagination
                    page={modulesPage}
                    totalPages={Math.max(1, Math.ceil(chapterModules.length / cardsPerPage))}
                    onChange={setModulesPage}
                  />
                  </>
                )}

                {/* ── The course's final test: its own card after the chapters ── */}
                {finalTest && (() => {
                  const locked = isLessonLocked(finalTest.lesson);
                  const passed = finalTest.lesson.completed || (!!finalTest.lesson.assessmentId && passedAssessmentIds.has(finalTest.lesson.assessmentId));
                  return (
                    <div className="mt-10">
                      <div className="mb-4 flex items-center gap-3">
                        <span className="h-6 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                        <h2 className="text-lg font-bold text-slate-800">Final test</h2>
                        <span className="h-px flex-1 bg-gradient-to-r from-slate-200 to-transparent" aria-hidden="true" />
                      </div>
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        <ThumbnailCard
                          title={finalTest.lesson.lessonTitle}
                          subtitle={`Final test · ${finalTest.lesson.durationMinutes} min`}
                          thumbnailUrl={finalTest.lesson.thumbnail || null}
                          cornerTag={<span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-900">🏆 Final test</span>}
                          badge={locked ? <LockedPill /> : passed ? <CompletedPill /> : undefined}
                          disabled={locked}
                          onClick={() => selectLesson(finalTest.mod, finalTest.lesson)}
                        >
                          <span className="text-xs text-slate-500">{locked ? 'Unlocks when the chapters before it are done.' : passed ? 'Passed' : 'Finish the chapters, then take this test.'}</span>
                        </ThumbnailCard>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {/* ── Level 2: Lessons grid, scoped to the selected module only ── */}
            {view === 'lessons' && selectedModule && (
              <>
                <button
                  onClick={() => setView('modules')}
                  className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800"
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                  </svg>
                  Back to Modules
                </button>
                <h2 className="text-lg font-bold text-slate-800">{selectedModule.moduleName}</h2>
                {selectedModule.description && (
                  <p className="mt-1 text-sm text-slate-500">{selectedModule.description}</p>
                )}

                <div className="mt-4">
                  {chapterLessons(selectedModule).length === 0 ? (
                    <EmptyState text="No lessons in this module yet." />
                  ) : (
                    <>
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {chapterLessons(selectedModule).slice(lessonsPage * cardsPerPage, (lessonsPage + 1) * cardsPerPage).map((lesson) => {
                        const locked = isLessonLocked(lesson);
                        return (
                          <ThumbnailCard
                            key={lesson.id}
                            title={lesson.lessonTitle}
                            subtitle={`${lesson.lessonType} · ${lesson.durationMinutes} min`}
                            thumbnailUrl={lesson.thumbnail}
                            cornerTag={<span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white"><LessonIcon type={lesson.lessonType} /></span>}
                            badge={locked ? <LockedPill /> : lesson.completed ? <CompletedPill /> : undefined}
                            disabled={locked}
                            onClick={() => selectLesson(selectedModule, lesson)}
                          />
                        );
                      })}
                    </div>
                    <CardPagination
                      page={lessonsPage}
                      totalPages={Math.max(1, Math.ceil(chapterLessons(selectedModule).length / cardsPerPage))}
                      onChange={setLessonsPage}
                    />
                    </>
                  )}
                </div>

                {nextModuleAfter(selectedModule) && (
                  <div className="mt-6 flex flex-col items-end gap-2">
                    {!canAdvanceFromModule(selectedModule) && (
                      <p className="text-xs font-medium text-slate-500">
                        {firstPending(chapterLessons(selectedModule))
                          ? `Pass the test of “${firstPending(chapterLessons(selectedModule))!.lessonTitle}” to unlock the next module.`
                          : moduleTestRequired(selectedModule) && !moduleTestPassed(selectedModule)
                            ? 'Pass this module\'s test to unlock the next module.'
                            : 'Complete every lesson in this module to unlock the next one.'}
                      </p>
                    )}
                    <button
                      onClick={() => { const next = nextModuleAfter(selectedModule); if (next) openModule(next); }}
                      disabled={!canAdvanceFromModule(selectedModule)}
                      className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-yellow-400 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:active:scale-100"
                    >
                      Next Module: {nextModuleAfter(selectedModule)?.moduleName}
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                      </svg>
                    </button>
                  </div>
                )}
              </>
            )}

            {/* ── Level 3: Lesson content ── */}
            {view === 'lesson' && activeLesson && (
              <>
                <button
                  onClick={() => setView(selectedModule?.lessons.length === 1 ? 'modules' : 'lessons')}
                  className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800"
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                  </svg>
                  Back to {selectedModule?.lessons.length === 1 ? 'Modules' : selectedModule?.moduleName ?? 'Lessons'}
                </button>

                {/* the lessons screen is skipped for a one-lesson module, so its description is shown here instead */}
                {selectedModule?.lessons.length === 1 && selectedModule.description && (
                  <p className="mb-4 text-sm text-slate-500">{selectedModule.description}</p>
                )}

                <LessonContent
                  lesson={activeLesson}
                  onLaunchAssignment={handleLaunchAssignment}
                  onLaunchQuiz={handleLaunchQuiz}
                  watermarkEnabled={data.course.watermarkEnabled}
                  watermarkText={data.course.watermarkText}
                  watermarkOrientation={data.course.watermarkOrientation}
                  watermarkOpacity={data.course.watermarkOpacity}
                  noCopy={data.course.noCopy}
                  recordReading={!preview}
                  initialPartId={startAt?.lessonId === activeLesson.id ? startAt.partId : undefined}
                  finishAction={
                    !activeLessonDone && !lessonOwnTestBlocks
                      ? { label: 'Mark complete & continue', onClick: () => void handleMarkComplete() }
                      : activeLessonDone && hasNext && !nextLessonLocked
                      ? { label: 'Next topic →', onClick: goNext }
                      : undefined
                  }
                  endSlot={lessonExtrasNode}
                  endUnlocked={lessonOwnTestPassed || (!!activeLesson.assessmentId && activeLesson.testRequired === false)}
                />

                {!lessonHasParts && lessonExtrasNode}

                {activeLessonDone && !preview && <RatingPrompt kind="lesson" itemId={activeLesson.id} title={activeLesson.lessonTitle} />}

                {/* navigation footer */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6">
                  <button
                    onClick={goPrev}
                    disabled={!hasPrev}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                    </svg>
                    Previous
                  </button>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* A test lesson is completed by PASSING the test, never by pressing this button. */}
                    {!activeLessonDone && !(activeLesson.lessonType === 'quiz' && activeLesson.assessmentId) && (
                      <button
                        onClick={handleMarkComplete}
                        disabled={completing || lessonOwnTestBlocks}
                        title={lessonOwnTestBlocks ? 'Pass the test on this lesson first' : undefined}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        {completing ? 'Saving…' : 'Mark Page Complete'}
                      </button>
                    )}

                    <button
                      onClick={goNext}
                      disabled={!hasNext || nextLessonLocked}
                      title={nextLessonLocked ? nextLockedReason : undefined}
                      className="inline-flex items-center gap-2 rounded-xl bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-yellow-400 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
                    >
                      {enrollment.status === 'COMPLETED' ? 'Review Next' : 'Next'}
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                      </svg>
                    </button>
                  </div>
                </div>

                {nextLessonLocked && (
                  <p className="mt-2 text-right text-xs font-medium text-slate-500">{nextLockedReason}</p>
                )}

                {/* course completion banner */}
                {localPct >= 100 && (
                  <div className="mt-6 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
                    <svg className="h-6 w-6 flex-shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    </svg>
                    <div>
                      <p className="font-bold">Course Completed!</p>
                      <p className="text-sm">You have successfully completed <strong>{course.courseName}</strong>.</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}

      {activeQuizLesson?.assessmentId && user?.id && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-0 backdrop-blur-sm sm:p-4">
          <div className="mx-auto max-w-4xl rounded-none bg-white p-0 shadow-2xl sm:rounded-2xl sm:p-6">
            <AssessmentPlayer
              assessmentId={activeQuizLesson.assessmentId}
              employeeId={user.id}
              onFinish={handleQuizFinished}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default CoursePlayer;
