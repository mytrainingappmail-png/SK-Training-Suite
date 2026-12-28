import { ZoneOverlay, effectiveZones } from "../../components/quiz/hotspotZones";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { ROUTES } from "../../constants/routes";
import { QUIZ_ALL_DONE_AWAY_SECONDS, QUIZ_ALL_DONE_PAUSE_SECONDS } from "../../constants/quizTiming";
import { useQuizSessionRealtime } from "../../hooks/quiz/useQuizSessionRealtime";
import { useServerClock } from "../../hooks/quiz/useServerClock";
import { supabaseQuiz } from "../../lib/supabaseQuiz";
import { getQuiz } from "../../services/quiz/quizService";
import { startQuiz, advanceQuestion, endSession, practiceLeave } from "../../services/quiz/quizSessionService";
import { canEditQuizContent, getCurrentQuizAdmin } from "../../services/quiz/quizAdminSession";
import { getSessionResults, setQuizStartTimer } from "../../repositories/quiz/quizSessionRepository";
import { getAnswerDistribution } from "../../repositories/quiz/quizAnalyticsRepository";
import { getSettings } from "../../repositories/quiz/quizSettingsRepository";
import { buildDetailedReportCsv } from "../../services/quiz/quizReportService";
import { downloadCsvFile } from "../../services/quiz/quizCsvService";
import { playTone } from "../../services/quiz/quizSoundService";
import { rankByMarks, isCertEligible, marksOf, percentOfMarks, outOf, withOwnTotals, MEDALS } from "../../services/quiz/quizRankingService";
import GradeBadge from "../../components/quiz/GradeBadge";
import QuizSessionResultCardButton from "../../components/quiz/QuizSessionResultCardButton";
import QuizAdminCertificateButton from "../../components/quiz/QuizAdminCertificateButton";
import QuizPaperControl from "../../components/quiz/QuizPaperControl";
import CertificateControl from "../../components/quiz/CertificateControl";
import HostOptions from "../../components/quiz/HostOptions";
import { useCertificateRule } from "../../hooks/quiz/useCertificateRule";
import QuizConfetti from "../../components/quiz/QuizConfetti";
import { HorizontalBars, type ChartPoint } from "../../components/quiz/QuizDashboardCharts";
import { getQuizLiveAdmin, stopQuizParticipant, resumeQuizParticipant } from "../../repositories/quiz/quizParticipantRepository";
import type { QuizWithQuestions, QuizGrade, QuizSettings, QuizLiveRow } from "../../types/quiz";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];
const ANSWER_COLORS = ["#e11d48", "#2563eb", "#f59e0b", "#16a34a", "#8b5cf6", "#0891b2"];
const UI_SCALES = [100, 115, 130, 150];
// Players report presence about every 8-12 seconds (the server only records it that often).
const PRESENCE_STALE_MS = 25000;

export default function QuizHostLivePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { session, participants: joined, connected } = useQuizSessionRealtime(sessionId ?? null);
  // Database time, so this screen's countdown can't be thrown off by the host PC's own clock.
  const serverNow = useServerClock(supabaseQuiz);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const canEdit = canEditQuizContent();
  const admin = getCurrentQuizAdmin();

  const [quiz, setQuiz] = useState<QuizWithQuestions | null>(null);
  // "N random questions each": every player carries their own totals, so percentages and ranks match the server's
  const participants = useMemo(() => withOwnTotals(joined, quiz?.questions ?? []), [joined, quiz]);
  const ownPapers = participants.some((p) => p.question_ids);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [csvDownloading, setCsvDownloading] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [optionBars, setOptionBars] = useState<ChartPoint[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [settings, setSettings] = useState<QuizSettings | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [uiScale, setUiScale] = useState(100);
  const [answeredCount, setAnsweredCount] = useState(0);
  // each player's running answered / right / wrong, refreshed every few seconds while the quiz is on
  const [liveStats, setLiveStats] = useState<Record<string, QuizLiveRow>>({});
  const [controlBusy, setControlBusy] = useState<string | null>(null);
  const [controlError, setControlError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  // the start countdown: minutes typed by the host, and the database time it ends (undefined = whatever the session row says)
  const [timerMinutes, setTimerMinutes] = useState("");
  const [timerBusy, setTimerBusy] = useState(false);
  const [timerError, setTimerError] = useState("");
  const [startAtOverride, setStartAtOverride] = useState<string | null | undefined>(undefined);
  const autoStartedRef = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoAdvancedRef = useRef(false);
  const endedHandledRef = useRef(false);
  // Synchronous re-entry guard — a manual Next click can otherwise race the
  // auto-advance timer's own in-flight call (or a second real click), each
  // independently calling advanceQuestion() and incrementing
  // current_question_index twice instead of once. `advancing` (state) only
  // drives the button's disabled look; this ref is what actually blocks it,
  // since state updates aren't synchronous.
  const advancingRef = useRef(false);

  useEffect(() => {
    if (!canEdit) navigate(ROUTES.QUIZ_ADMIN_QUIZZES, { replace: true });
  }, [canEdit, navigate]);

  useEffect(() => {
    if (!session) return;
    getQuiz(session.quiz_id).then(setQuiz);
  }, [session?.quiz_id]);

  useEffect(() => {
    const admin = getCurrentQuizAdmin();
    if (!admin) return;
    getSettings(admin.company_id).then(setSettings);
  }, []);

  // Start countdown: while the quiz is in the lobby and a start time is set, count down on the database clock and start the quiz
  // when it reaches zero (it waits for the first player if nobody has joined yet). The host screen does the starting, so it stays open.
  const startAtIso = startAtOverride !== undefined ? startAtOverride : session?.scheduled_start_at ?? null;
  const countdownActive = session?.phase === "lobby" && !!startAtIso;
  const [, setCountdownTick] = useState(0);
  useEffect(() => {
    if (!countdownActive || !startAtIso || !sessionId) return;
    const startMs = new Date(startAtIso).getTime();
    const t = setInterval(() => {
      setCountdownTick((n) => n + 1);
      if (!autoStartedRef.current && serverNow() >= startMs && participants.length > 0) {
        autoStartedRef.current = true;
        void startQuiz(sessionId).catch(() => { autoStartedRef.current = false; });
      }
    }, 500);
    return () => clearInterval(t);
  }, [countdownActive, startAtIso, sessionId, participants.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // A "last seen" presence dot needs to visibly go stale over time even
  // without new data arriving — this just forces a re-render every few
  // seconds so "12s ago" style checks stay current.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  // quiz.questions is always in natural display_order — when the quiz has
  // shuffle_questions on, session.question_order (set once at launch) holds
  // the actual per-session sequence, and the host must follow it too so the
  // host's screen and every participant's screen show the same question.
  // question_order is ALSO already pre-filtered to visible-only questions
  // (hidden ones are never included) — so orderedQuestions.length, not
  // quiz.questions.length, is the true "how many questions in this live
  // session" count used everywhere below. Using the raw quiz.questions.length
  // (which includes hidden questions) made the session think there were
  // more questions left than question_order actually has, so it would try
  // to advance past the end of the array instead of ending — the exact
  // "stuck on a blank screen, had to click End" bug.
  const orderedQuestions =
    quiz && session?.question_order
      ? (session.question_order.map((id) => quiz.questions.find((q) => q.id === id)).filter(Boolean) as typeof quiz.questions)
      : quiz?.questions ?? [];
  const totalQuestions = orderedQuestions.length;
  const totalMarks = orderedQuestions.reduce((sum, q) => sum + (q.marks || 1), 0);
  const currentQuestion = session ? orderedQuestions[session.current_question_index] ?? null : null;

  // "Move ahead" quiz: every player has pressed Finish, so there is nothing left to wait for. Without this the host timer kept
  // counting question by question and the trainer had to press Next all the way to the end to get the results.
  // A player who has been away a while (closed the page, lost signal) is not waited for.
  const playerFinished = (p: { my_index?: number | null }) => p.my_index != null && p.my_index >= totalQuestions;
  const playerAway = (p: { last_seen_at: string | null; joined_at: string }) =>
    now - new Date(p.last_seen_at ?? p.joined_at).getTime() > QUIZ_ALL_DONE_AWAY_SECONDS * 1000;
  const everyoneFinished =
    canEdit && session?.phase === "question" && session.allow_early_next === true && totalQuestions > 0 &&
    participants.some(playerFinished) && !participants.some((p) => !playerFinished(p) && !playerAway(p));

  useEffect(() => {
    if (!everyoneFinished || !sessionId) return;
    const t = setTimeout(() => { void endSession(sessionId).catch(() => { /* the End button still works */ }); }, QUIZ_ALL_DONE_PAUSE_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [everyoneFinished, sessionId]);

  const liveActive = !!session && (session.phase === "question" || session.phase === "paused");
  useEffect(() => {
    if (!sessionId || !liveActive) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function run() {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        try {
          const rows = await getQuizLiveAdmin(sessionId as string);
          if (!cancelled) setLiveStats(Object.fromEntries(rows.map((r) => [r.participant_id, r])));
        } catch { /* the board just keeps its last numbers */ }
      }
      if (!cancelled) timer = setTimeout(() => { void run(); }, 3000);
    }
    void run();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, liveActive]);

  async function refreshLive() {
    if (!sessionId) return;
    try {
      const rows = await getQuizLiveAdmin(sessionId);
      setLiveStats(Object.fromEntries(rows.map((r) => [r.participant_id, r])));
    } catch { /* next poll catches up */ }
  }

  async function handleStopPlayer(id: string, name: string) {
    const reason = prompt(`Pause ${name}? They cannot answer until you resume them — the quiz keeps going for everyone else.\n\nReason (optional, they will see it):`, "");
    if (reason === null) return;
    setControlBusy(id);
    setControlError("");
    try { await stopQuizParticipant(id, reason); await refreshLive(); } catch (e) { setControlError(e instanceof Error ? e.message : "Could not pause the player."); } finally { setControlBusy(null); }
  }

  async function handleResumePlayer(id: string) {
    setControlBusy(id);
    setControlError("");
    try { await resumeQuizParticipant(id); await refreshLive(); } catch (e) { setControlError(e instanceof Error ? e.message : "Could not resume the player."); } finally { setControlBusy(null); }
  }

  const REVEAL_PAUSE_MS = 2500;

  useEffect(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    setRevealed(false);
    setAnsweredCount(0);
    if (!session || session.phase !== "question" || !currentQuestion) return;

    const total = currentQuestion.timer_seconds ?? quiz?.default_timer_seconds ?? 30;
    // Anchored off the server's question_started_at so the host's own
    // countdown display can't drift from what every participant sees.
    const elapsedSec = session.question_started_at
      ? Math.floor((serverNow() - new Date(session.question_started_at).getTime()) / 1000)
      : 0;
    setSecondsLeft(Math.max(0, total - Math.max(0, elapsedSec)));
    autoAdvancedRef.current = false;
    // The question THIS timer belongs to. If the session has moved on by the time
    // the reveal pause ends, the server ignores the request instead of skipping one.
    const timerQuestionIndex = session.current_question_index;

    // The time left is worked out from the database's start time on every beat, never by counting down, so a host laptop whose
    // tab was in the background (timers slowed or paused) shows the true time and advances on time, in step with the trainees.
    const startedAt = session.question_started_at;
    let shown = -1;
    tickRef.current = setInterval(() => {
      const left = startedAt
        ? Math.max(0, Math.min(total, total - Math.floor((serverNow() - new Date(startedAt).getTime()) / 1000)))
        : Math.max(0, (shown < 0 ? total : shown) - 1);
      if (left === shown) return;
      shown = left;
      setSecondsLeft(left);
      if (left <= 0) {
        if (!autoAdvancedRef.current) {
          autoAdvancedRef.current = true;
          // Pop the correct option in color for the host before auto-advancing,
          // instead of jumping straight to the next question.
          setRevealed(true);
          revealTimerRef.current = setTimeout(() => handleNext(timerQuestionIndex), REVEAL_PAUSE_MS);
        }
      } else if (left <= 6) {
        playTone("tick");
      }
    }, 250);

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    };
    // currentQuestion?.id is in the list because, when the host reloads this page in the middle of a question, the questions
    // arrive AFTER the session - without it the countdown would stay at 0 (and not run) for the rest of that question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.phase, session?.current_question_index, session?.question_started_at, currentQuestion?.id]);

  // Live "X of Y answered" — subscribes to new quiz_answers rows for this
  // session and counts the ones matching whichever question is current,
  // resetting to 0 every time the question changes.
  useEffect(() => {
    if (!sessionId || session?.phase !== "question" || !currentQuestion) return;
    const questionId = currentQuestion.id;
    let cancelled = false;
    // With "move ahead" on, some players already answered this question before the host got here — count those too.
    if (session?.allow_early_next) {
      void supabaseQuiz
        .from("quiz_answers")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId)
        .eq("question_id", questionId)
        .then(({ count }) => { if (!cancelled && typeof count === "number") setAnsweredCount((c) => Math.max(c, count)); });
    }
    const channel = supabaseQuiz
      .channel(`quiz-answers-${sessionId}-${questionId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "quiz_answers", filter: `session_id=eq.${sessionId}` },
        (payload) => {
          const row = payload.new as { question_id: string };
          // With a per-player question order every player is on a different question at the
          // same moment, so "answers to THIS question" would stay near zero — count the
          // answers that came in while this slot of the quiz was live instead.
          if (quiz?.shuffle_questions_per_participant || row.question_id === questionId) setAnsweredCount((c) => c + 1);
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabaseQuiz.removeChannel(channel);
    };
  }, [sessionId, session?.phase, currentQuestion?.id]);

  useEffect(() => {
    if (!sessionId || !quiz || session?.phase !== "ended" || endedHandledRef.current) return;
    endedHandledRef.current = true;

    setShowConfetti(true);
    const confettiTimer = setTimeout(() => setShowConfetti(false), 4000);

    getAnswerDistribution(sessionId, quiz.id).then((questions) => {
      const totals: number[] = [];
      for (const q of questions) {
        q.options.forEach((o, i) => {
          totals[i] = (totals[i] ?? 0) + o.count;
        });
      }
      const grand = totals.reduce((s, n) => s + n, 0);
      setOptionBars(
        totals.slice(0, 4).map((count, i) => ({
          label: `Option ${OPTION_LETTERS[i]}`,
          value: grand === 0 ? 0 : Math.round((count / grand) * 100),
        }))
      );
    });

    return () => clearTimeout(confettiTimer);
  }, [sessionId, quiz, session?.phase]);

  async function handleStart() {
    if (!sessionId) return;
    await startQuiz(sessionId);
  }

  async function handleSetTimer(minutes: number | null) {
    if (!sessionId) return;
    setTimerBusy(true);
    setTimerError("");
    try {
      const at = await setQuizStartTimer(sessionId, minutes === null ? null : Math.round(minutes * 60));
      setStartAtOverride(at);
      autoStartedRef.current = false;
      if (minutes === null) setTimerMinutes("");
    } catch (e) {
      setTimerError(e instanceof Error ? e.message : "Could not set the timer.");
    } finally {
      setTimerBusy(false);
    }
  }

  async function handleNext(fromIndex?: number) {
    if (!sessionId || !quiz) return;
    if (advancingRef.current) return; // already advancing — ignore a racing second trigger
    advancingRef.current = true;
    setAdvancing(true);
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    autoAdvancedRef.current = true;
    try {
      const result = await advanceQuestion(sessionId, totalQuestions, fromIndex ?? sessionRef.current?.current_question_index);
      if (result === "ended") {
        // realtime pushes phase='ended' to this same page — stay here to show the podium
      }
    } finally {
      advancingRef.current = false;
      setAdvancing(false);
    }
  }

  // the switch answers at once; the live session row follows a moment later
  const [savedChoice, setSavedChoice] = useState<{ id: string; practice: boolean } | null>(null);
  useEffect(() => { setSavedChoice(null); }, [session?.is_practice]);
  const isPractice = savedChoice && savedChoice.id === sessionId ? savedChoice.practice : session?.is_practice === true;
  const certRule = useCertificateRule(session?.quiz_id, admin?.company_id);
  const [shownChoice, setShownChoice] = useState<{ id: string; show: boolean } | null>(null);
  useEffect(() => { setShownChoice(null); }, [session?.hide_trainee_result]);
  const showResult = shownChoice && shownChoice.id === sessionId ? shownChoice.show : session?.hide_trainee_result !== true;

  /** Leaving a practice run closes it and schedules it for deletion; a real quiz just navigates. */
  async function handleLeave(to: string) {
    if (isPractice && sessionId) {
      const running = session?.phase !== "ended";
      if (!confirm(running ? "Saving is OFF. Leave? It ends for everyone and its results are deleted." : "Saving is OFF. Leave? These results will be deleted.")) return;
      try { await practiceLeave("quiz", sessionId); } catch { /* it is also cleaned up automatically after 24 hours */ }
    }
    navigate(to);
  }

  async function handleEnd() {
    if (!sessionId) return;
    if (!confirm("End this quiz now?")) return;
    await endSession(sessionId);
  }

  async function handleDownloadCsv() {
    if (!sessionId) return;
    setCsvDownloading(true);
    try {
      const rows = await getSessionResults(sessionId);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsvFile(`quiz-result-${stamp}.csv`, buildDetailedReportCsv(rows));
    } finally {
      setCsvDownloading(false);
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function isActive(lastSeenAt: string | null): boolean {
    if (!lastSeenAt) return false;
    return now - new Date(lastSeenAt).getTime() < PRESENCE_STALE_MS;
  }

  if (!session || !quiz) {
    return <div className="text-slate-500 text-sm p-8">Loading session…</div>;
  }

  const scale = uiScale / 100;
  const brandName = settings?.brand_name?.trim();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 relative overflow-hidden flex flex-col">
      <div
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "radial-gradient(circle at 15% 10%, #6366F1 0%, transparent 35%), radial-gradient(circle at 85% 30%, #F59E0B 0%, transparent 30%), radial-gradient(circle at 50% 90%, #A855F7 0%, transparent 35%)",
        }}
      />

      <div className="relative flex items-center justify-between px-6 py-3 border-b border-slate-800 bg-slate-950/80 backdrop-blur">
        <div className="flex items-center gap-3 min-w-0">
          {settings?.brand_logo_url && (
            <img src={settings.brand_logo_url} alt="" className="h-9 w-9 rounded-lg object-contain bg-white/5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-bold text-sm truncate">{quiz.title}</div>
            {brandName && <div className="text-[11px] text-slate-500 truncate">{brandName}</div>}
            {isPractice && <div className="text-[10px] font-bold uppercase tracking-wide text-sky-300">🧪 Practice — nothing is saved</div>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!connected && (
            <span className="flex items-center gap-1.5 text-xs font-bold text-red-400 animate-pulse" title="Live connection dropped — reconnecting automatically">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              Reconnecting…
            </span>
          )}
          <span className="text-xs text-slate-400">PIN:</span>
          <span className="font-mono font-bold text-amber-400 tracking-widest text-lg">{session.pin}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1 border border-slate-700 rounded-lg px-1.5 py-1">
            <span className="text-[10px] text-slate-500 px-1">Aa</span>
            {UI_SCALES.map((s) => (
              <button
                key={s}
                onClick={() => setUiScale(s)}
                title={`${s}% text size`}
                className={`text-[11px] font-semibold rounded px-1.5 py-0.5 transition-colors ${
                  uiScale === s ? "bg-amber-400 text-amber-950" : "text-slate-400 hover:text-white"
                }`}
              >
                {s}%
              </button>
            ))}
          </div>
          <button
            onClick={toggleFullscreen}
            title="Fullscreen — best for projecting"
            className="text-xs font-semibold text-slate-300 border border-slate-700 rounded-lg px-3 py-1.5"
          >
            ⛶
          </button>
          <button
            onClick={() => void handleLeave(ROUTES.QUIZ_ADMIN_QUIZZES)}
            className="text-xs font-semibold text-slate-300 border border-slate-700 rounded-lg px-3 py-1.5"
          >
            ← Back
          </button>
          <button
            onClick={handleEnd}
            className="text-xs font-semibold text-red-300 border border-red-900/50 rounded-lg px-3 py-1.5"
          >
            ⏹ End
          </button>
        </div>
      </div>

      <div className="relative grid grid-cols-1 lg:grid-cols-[1fr_300px] flex-1">
        <div className="p-4 sm:p-8">
          <div className="mb-5">
            <HostOptions
              kind="quiz"
              sessionId={session.id}
              saving={!isPractice}
              showSwitches={!session.open_link_id}
              showResult={showResult}
              onShowResultChange={(show) => setShownChoice({ id: session.id, show })}
              canEdit={canEdit}
              onSaveChange={(save) => setSavedChoice({ id: session.id, practice: !save })}
            >
              <CertificateControl rule={certRule} kind="quiz" canEdit={canEdit} />
            </HostOptions>
          </div>

          {session.phase === "lobby" && (
            <div className="text-center space-y-6">
              <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">Share this PIN</div>
              <div className="font-mono text-5xl font-bold text-amber-400 tracking-[0.2em] bg-slate-900 border-2 border-amber-500/40 shadow-[0_0_40px_-8px_rgba(251,191,36,0.4)] rounded-2xl py-6">
                {session.pin}
              </div>
              <div className="text-sm text-slate-400">
                {participants.length} player{participants.length === 1 ? "" : "s"} in lobby
              </div>
              <div className="flex flex-wrap gap-2 justify-center">
                {participants.map((p) => (
                  <span key={p.id} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm">
                    {p.display_name}
                  </span>
                ))}
              </div>
              <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-left space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">⏱ Start timer (optional)</div>
                {startAtIso ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400">The quiz starts by itself in</div>
                      <div className="font-mono text-3xl font-black text-amber-400">
                        {(() => {
                          const left = Math.max(0, Math.ceil((new Date(startAtIso).getTime() - serverNow()) / 1000));
                          return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
                        })()}
                      </div>
                      {participants.length === 0 && <div className="text-[11px] text-amber-300">Waiting for the first player to join.</div>}
                    </div>
                    <button
                      onClick={() => void handleSetTimer(null)}
                      disabled={timerBusy}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
                    >
                      ✕ Cancel timer
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">Start in</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(e.target.value)}
                      placeholder="minutes"
                      className="w-24 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-sm text-white outline-none focus:border-violet-500"
                    />
                    <button
                      onClick={() => void handleSetTimer(Number(timerMinutes))}
                      disabled={timerBusy || !(Number(timerMinutes) > 0)}
                      className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                    >
                      Start the countdown
                    </button>
                  </div>
                )}
                <p className="text-[11px] text-slate-500">Players see the countdown on their phones. Keep this screen open - it starts the quiz at zero. You can still press Start any time.</p>
                {timerError && <div className="text-xs text-red-300">{timerError}</div>}
              </div>
              <button
                onClick={handleStart}
                disabled={participants.length === 0}
                className="bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 disabled:opacity-40 text-amber-950 font-bold rounded-xl px-8 py-3 shadow-lg shadow-amber-500/20"
              >
                ▶ Start Quiz
              </button>
            </div>
          )}

          {session.phase === "question" && currentQuestion && (
            <div className="space-y-6">
              {quiz.shuffle_options && !quiz.shuffle_questions_per_participant && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  🔀 Answer order is shuffled on every player's phone — their A/B/C/D will not match the order shown here. (Turn off “Shuffle answer order for each player” in the quiz settings to keep it the same.)
                </div>
              )}
              {everyoneFinished && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-200">
                  ✅ Everyone has finished - ending the quiz and showing the results…
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
                    Q{session.current_question_index + 1} of {totalQuestions} <span className="text-slate-500">· {ownPapers ? "each player has their own questions" : `${totalMarks} marks total`}</span>
                    <span className="ml-3 text-emerald-400">{answeredCount}/{participants.length} answered</span>
                    {session.allow_early_next && (() => {
                      const ahead = participants.filter((p) => p.my_index != null && p.my_index > session.current_question_index && p.my_index < totalQuestions).length;
                      const done = participants.filter((p) => p.my_index != null && p.my_index >= totalQuestions).length;
                      return ahead + done > 0 ? (
                        <span className="ml-3 text-amber-300" title="Players who pressed Next to get ahead of this question">
                          ⏩ {ahead} ahead{done > 0 ? ' · ' + done + ' finished' : ''}
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <div className="font-semibold mt-1" style={{ fontSize: `${1.125 * scale}rem` }}>
                    {quiz.shuffle_questions_per_participant ? "🕵️ Anti-cheat mode is on" : currentQuestion.question_text}
                  </div>
                </div>
                <div
                  className={`h-16 w-16 rounded-full border-4 flex items-center justify-center font-mono font-bold text-xl shrink-0 ${
                    secondsLeft <= 5 ? "border-red-500 text-red-400 animate-pulse" : "border-amber-400"
                  }`}
                >
                  {secondsLeft}
                </div>
              </div>

              {quiz.shuffle_questions_per_participant ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/60 px-4 py-6 text-center text-sm text-slate-400">
                  Every employee has their own shuffled question right now — there's no single "current question" to show here. The count above and the leaderboard still update live.
                </div>
              ) : currentQuestion.type === "hotspot" && currentQuestion.image_url ? (
                <div className="relative inline-block max-w-full rounded-xl overflow-hidden border border-slate-800">
                  <img src={currentQuestion.image_url} alt="" className="block max-w-full h-auto" draggable={false} />
                  {revealed && <ZoneOverlay zones={effectiveZones(currentQuestion)} tone="correct" />}
                </div>
              ) : (
              <div className="space-y-2">
                {currentQuestion.options.map((opt, i) => (
                  <div
                    key={opt.id}
                    style={{ fontSize: `${0.875 * scale}rem`, borderLeft: `4px solid ${ANSWER_COLORS[i % ANSWER_COLORS.length]}` }}
                    className={`rounded-lg pl-3 pr-4 py-3 font-medium flex items-center justify-between transition-colors ${
                      revealed && opt.is_correct
                        ? "bg-emerald-500/20 border-2 border-emerald-400 text-emerald-200"
                        : "bg-slate-800"
                    }`}
                  >
                    <span>{opt.option_text}</span>
                    {revealed && opt.is_correct && <span className="text-emerald-300 font-bold">✓ Correct</span>}
                  </div>
                ))}
              </div>
              )}

              <div className="flex justify-end">
                <button
                  onClick={() => void handleNext()}
                  disabled={advancing}
                  className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg px-5 py-2.5"
                >
                  {advancing ? "…" : session.current_question_index + 1 >= totalQuestions ? "Finish Quiz ✓" : "Next Question →"}
                </button>
              </div>
            </div>
          )}

          {session.phase === "ended" && (
            <div className="space-y-6">
              {showConfetti && <QuizConfetti />}

              <div className="text-center py-4">
                <div className="text-3xl mb-2">🏆</div>
                <div className="text-xl font-bold">Quiz Complete!</div>
                <div className="text-xs text-slate-500 mt-1">All participants results below</div>
              </div>
              <Podium participants={participants} />

              {participants.length > 0 && (
                <div className="flex flex-wrap justify-center gap-3">
                  <QuizSessionResultCardButton
                    data={{
                      quizTitle: quiz.title,
                      pin: session.pin,
                      participants: rankByMarks(participants).map((p) => ({
                        display_name: p.display_name,
                        percent: percentOfMarks(p, totalQuestions, totalMarks),
                      })),
                      ...gradeCounts(participants, totalQuestions, totalMarks, quiz),
                    }}
                  />
                  {isPractice && (
                    <p className="w-full text-xs text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-lg px-3 py-2">
                      🧪 Practice: the results are not saved. Press <b>Back</b> when you are done and they are deleted.
                    </p>
                  )}
                  {!isPractice && (<button
                    onClick={handleDownloadCsv}
                    disabled={csvDownloading}
                    className="text-sm font-semibold bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-amber-950 rounded-lg px-4 py-2"
                  >
                    ⬇ {csvDownloading ? "Preparing…" : "Export CSV"}
                  </button>)}
                  {!isPractice && (<button
                    onClick={() => navigate(ROUTES.QUIZ_ADMIN_RESULTS)}
                    className="text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-lg px-4 py-2"
                  >
                    📋 View Results
                  </button>)}
                  <button
                    onClick={() => void handleLeave(ROUTES.QUIZ_ADMIN_DASHBOARD)}
                    className="text-sm font-semibold text-slate-300 border border-slate-700 rounded-lg px-4 py-2"
                  >
                    ← Dashboard
                  </button>
                </div>
              )}

              {participants.length > 0 && (
                <>
                  {/* Result Summary */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <div className="text-sm font-bold text-white mb-3">
                      📊 Result Summary — {participants.length} Participant{participants.length === 1 ? "" : "s"}
                    </div>
                    <HorizontalBars
                      data={(() => {
                        const counts = gradeCounts(participants, totalQuestions, totalMarks, quiz);
                        const total = Math.max(1, participants.length);
                        return [
                          { label: `Pass (${quiz.passing_score_pct}%+)`, value: Math.round((counts.passCount / total) * 100) },
                          {
                            label: `Improve (${quiz.improve_threshold_pct}-${quiz.passing_score_pct - 1}%)`,
                            value: Math.round((counts.improveCount / total) * 100),
                          },
                          { label: `Fail (below ${quiz.improve_threshold_pct}%)`, value: Math.round((counts.failCount / total) * 100) },
                        ];
                      })()}
                      color="violet"
                    />
                  </div>

                  {/* All Participants with grade + integrity */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <div className="text-sm font-bold text-white mb-3">👥 All Participants — ranked by marks <span className="text-slate-500 font-normal">{ownPapers ? "(each on their own questions)" : `(out of ${totalMarks} total)`}</span></div>
                    <div className="space-y-1.5">
                      {rankByMarks(participants).map((p, i) => {
                          const grade = participantGrade(percentOfMarks(p, totalQuestions, totalMarks), quiz);
                          const pct = percentOfMarks(p, totalQuestions, totalMarks);
                          return (
                            <div key={p.id} className="flex items-center gap-3 bg-slate-800/60 rounded-lg px-3 py-2 text-sm">
                              <span className="font-mono text-xs text-slate-500 w-6 shrink-0">{MEDALS[i] ?? `#${i + 1}`}</span>
                              <span className="flex-1 truncate">{p.display_name}</span>
                              <span className="text-xs text-slate-400">
                                {marksOf(p)}/{outOf(p, totalQuestions, totalMarks)} marks · {pct}%
                              </span>
                              {p.tab_switch_count > 0 && (
                                <span
                                  title={`Switched away from the quiz tab ${p.tab_switch_count} time${p.tab_switch_count === 1 ? "" : "s"}`}
                                  className="text-[10px] font-bold text-red-300 bg-red-500/15 border border-red-500/30 rounded px-1.5 py-0.5"
                                >
                                  ⚠ {p.tab_switch_count}
                                </span>
                              )}
                              <GradeBadge grade={grade} rank={i + 1} />
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  {/* Integrity Check */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <div className="text-sm font-bold text-white mb-2">🛡️ Integrity Check</div>
                    {participants.every((p) => p.tab_switch_count === 0) ? (
                      <div className="text-sm text-emerald-300">No tab-switching detected — clean session ✅</div>
                    ) : (
                      <div className="space-y-1.5">
                        {participants
                          .filter((p) => p.tab_switch_count > 0)
                          .map((p) => (
                            <div key={p.id} className="text-sm text-red-300">
                              ⚠ {p.display_name} switched away {p.tab_switch_count} time{p.tab_switch_count === 1 ? "" : "s"} during the quiz
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Option A/B/C/D distribution */}
                  {optionBars.some((b) => b.value > 0) && (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                      <div className="text-sm font-bold text-white mb-1">📶 Answer Distribution</div>
                      <p className="text-xs text-slate-500 mb-3">Share of all answers given, by option position, across the whole quiz</p>
                      <HorizontalBars data={optionBars} color="amber" />
                    </div>
                  )}

                  {session && <QuizPaperControl session={session} defaultMinutes={settings?.paper_default_minutes ?? null} />}

                  {/* Certificates — competition-gated by cert_eligibility, not just a passing score */}
                  {(() => {
                    if (!certRule.loaded || !certRule.on) return null;
                    const ranked = rankByMarks(participants);
                    const eligible = ranked.filter((p, i) => {
                      const pct = percentOfMarks(p, totalQuestions, totalMarks);
                      return pct >= certRule.minPct && isCertEligible(i + 1, participantGrade(pct, quiz), certRule.who);
                    });
                    if (eligible.length === 0) return null;
                    return (
                      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                        <div className="text-sm font-bold text-white mb-1">🎖️ Certificates ({eligible.length} eligible)</div>
                        <p className="text-xs text-slate-500 mb-3">Change who gets it in the Certificate box at the top.</p>
                        <div className="space-y-2">
                          {eligible.map((p) => (
                            <div key={p.id} className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2 text-sm">
                              <span className="flex-1 truncate">
                                {p.display_name} <span className="text-slate-500">({percentOfMarks(p, totalQuestions, totalMarks)}%)</span>
                              </span>
                              {admin && <QuizAdminCertificateButton participantId={p.id} companyId={admin.company_id} />}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}
        </div>

        <div className="border-l border-slate-800 p-5 bg-slate-950/40">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">🏆 Leaderboard</div>
          <div className="space-y-1.5">
            {controlError && <div className="mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{controlError}</div>}
            {participants
              .slice()
              .sort((a, b) => b.score - a.score)
              .map((p, i) => {
                const lr = liveStats[p.id];
                const isPaused = !!p.stopped_at || !!lr?.stopped_at;
                const answered = lr?.answered_count ?? 0;
                return (
                <div
                  key={p.id}
                  style={{ borderLeft: i < 3 ? `3px solid ${["#FBBF24", "#CBD5E1", "#D97706"][i]}` : undefined }}
                  className={`bg-slate-900 rounded-lg px-3 py-2 ${isPaused ? "opacity-70 ring-1 ring-red-500/40" : ""}`}
                  title={p.last_seen_at ? `Last seen ${Math.max(0, Math.round((now - new Date(p.last_seen_at).getTime()) / 1000))}s ago` : undefined}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500 w-5">{i + 1}</span>
                    {p.last_seen_at && (
                      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isActive(p.last_seen_at) ? "bg-emerald-400" : "bg-slate-600"}`} />
                    )}
                    <span className="flex-1 truncate" style={{ fontSize: `${0.875 * scale}rem` }}>{p.display_name}</span>
                    {p.tab_switch_count > 0 && (
                      <span
                        title={`Switched away from the quiz tab ${p.tab_switch_count} time${p.tab_switch_count === 1 ? "" : "s"}`}
                        className="text-[10px] font-bold text-red-300 bg-red-500/15 border border-red-500/30 rounded px-1.5 py-0.5"
                      >
                        ⚠ {p.tab_switch_count}
                      </span>
                    )}
                    <span className="font-mono text-xs text-amber-400 font-bold" style={{ fontSize: `${0.75 * scale}rem` }}>{p.score}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 pl-7 text-[11px] font-mono">
                    <span className="text-slate-400" title="Questions answered so far">{answered}/{totalQuestions}</span>
                    <span className="font-bold text-emerald-300" title="Right">✅ {lr?.correct_count ?? p.correct_count}</span>
                    <span className="font-bold text-red-300" title="Wrong">❌ {lr?.wrong_count ?? 0}</span>
                    {settings?.leaderboard_show_percent !== false && (() => {
                      // by MARKS, like the result: while the quiz runs, marks earned out of the marks of the questions answered so far;
                      // once it has ended, exactly the result's own percentage
                      const over = session?.phase === "ended";
                      if (!over && !lr?.marks_answered) return <span className="text-slate-600" title="No answer yet">—%</span>;
                      const pct = over ? percentOfMarks(p, totalQuestions, totalMarks) : Math.round(((lr?.marks_got ?? 0) / (lr?.marks_answered ?? 1)) * 100);
                      return (
                        <span
                          title={over ? "Marks earned out of the total marks (same as the result)" : "Marks earned out of the marks of the questions answered so far"}
                          className={`rounded px-1.5 py-0.5 font-sans text-[11px] font-extrabold ${pct >= 70 ? "bg-emerald-500/20 text-emerald-300" : pct >= 40 ? "bg-amber-500/20 text-amber-300" : "bg-red-500/20 text-red-300"}`}
                        >
                          {pct}%
                        </span>
                      );
                    })()}
                    {isPaused && <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-sans text-[10px] font-bold text-red-300">⏸ PAUSED</span>}
                    {canEdit && session?.phase !== "ended" && (
                      <button
                        onClick={() => void (isPaused ? handleResumePlayer(p.id) : handleStopPlayer(p.id, p.display_name))}
                        disabled={controlBusy === p.id}
                        className={`ml-auto rounded-md px-2 py-0.5 font-sans text-[10px] font-bold disabled:opacity-50 ${isPaused ? "bg-emerald-600 text-white hover:bg-emerald-500" : "border border-red-500/40 text-red-300 hover:bg-red-500/10"}`}
                      >
                        {isPaused ? "▶ Start" : "⏹ Stop"}
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
          </div>
        </div>
      </div>

      <div className="relative border-t border-slate-800 px-6 py-3 text-center text-[11px] text-slate-500">
        {settings?.footer_text || (brandName ? `Presented by ${brandName}` : null)}
      </div>
    </div>
  );
}

function participantGrade(pct: number, quiz: QuizWithQuestions): QuizGrade {
  if (pct >= quiz.passing_score_pct) return "PASS";
  if (pct >= quiz.improve_threshold_pct) return "NEED_IMPROVEMENT";
  return "FAIL";
}

function gradeCounts(
  participants: { correct_count: number; marks_earned?: number | null }[],
  totalQuestions: number,
  totalMarks: number,
  quiz: QuizWithQuestions
): { passCount: number; improveCount: number; failCount: number } {
  let passCount = 0;
  let improveCount = 0;
  let failCount = 0;

  for (const p of participants) {
    const pct = percentOfMarks(p, totalQuestions, totalMarks);
    if (pct >= quiz.passing_score_pct) passCount += 1;
    else if (pct >= quiz.improve_threshold_pct) improveCount += 1;
    else failCount += 1;
  }

  return { passCount, improveCount, failCount };
}

function Podium({
  participants,
}: {
  participants: { id: string; display_name: string; correct_count: number; marks_earned?: number | null; total_response_time_ms: number }[];
}) {
  const sorted = rankByMarks(participants).slice(0, 3);
  return (
    <div className="flex items-end justify-center gap-4">
      {sorted.map((p, i) => (
        <div key={p.id} className="text-center">
          <div className="text-2xl">{MEDALS[i]}</div>
          <div className="text-sm font-semibold mt-1">{p.display_name}</div>
          <div className="text-xs font-mono text-amber-400">{marksOf(p)} {p.marks_earned == null ? "correct" : "marks"}</div>
        </div>
      ))}
      {sorted.length === 0 && <div className="text-slate-500 text-sm">No participants.</div>}
    </div>
  );
}
