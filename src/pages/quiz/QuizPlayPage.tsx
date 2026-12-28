import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { ROUTES } from "../../constants/routes";
import { supabaseQuizPlayer } from "../../lib/supabaseQuizPlayer";
import { useQuizSessionRealtime } from "../../hooks/quiz/useQuizSessionRealtime";
import { useServerClock } from "../../hooks/quiz/useServerClock";
import { getCurrentQuestion, submitAnswer, submitHotspotAnswer, heartbeat, getMyQuizPosition, moveAhead, type QuizPosition } from "../../services/quiz/quizPlayService";
import HotspotPlayer from "../../components/quiz/HotspotPlayer";
import ExamCalculator from "../../components/quiz/ExamCalculator";
import { effectiveZones } from "../../components/quiz/hotspotZones";
import { listParticipants, getQuizMyControl } from "../../repositories/quiz/quizParticipantRepository";
import { getPlayerSettings, getPaperDownloadAllowed } from "../../repositories/quiz/quizSettingsRepository";
import type { MyPaper } from "../../components/quiz/QuizMyPaperView";
import { backgroundStyle } from "../../utils/quizBackground";
import LiveTopCard from "../../components/quiz/LiveTopCard";
import { applyQuizFavicon } from "../../services/quiz/quizBrandingRuntimeService";
import { playTone } from "../../services/quiz/quizSoundService";
import { QUIZ_AUTO_NEXT_PAUSE_SECONDS } from "../../constants/quizTiming";
import { QUIZ_PAPER_WATCH_SECONDS, QUIZ_CERTIFICATE_RETRY_SECONDS } from "../../constants/quizPaperTiming";
import { getSession } from "../../repositories/quiz/quizSessionRepository";
import { issueMyCertificate } from "../../repositories/quiz/quizCertificateRepository";
import { getMyAnswerReview, getMyResult, getMyRank, flagTabSwitch } from "../../repositories/quiz/quizAnswerRepository";
import { rankByMarks, MEDALS } from "../../services/quiz/quizRankingService";
import QuizCertificateButton from "../../components/quiz/QuizCertificateButton";
import QuizConfetti from "../../components/quiz/QuizConfetti";
import { rankTitleFor, parseRankTitles } from "../../utils/rankTitles";
import RetryMistakes, { type RetryQuestion } from "../../components/quiz/RetryMistakes";
import LanguageToggle from "../../components/quiz/LanguageToggle";
import { useLobbyMusic } from "../../hooks/quiz/useLobbyMusic";
import LobbyMusicPlayer from "../../components/quiz/LobbyMusicPlayer";
import TopperMusicCard from "../../components/quiz/TopperMusicCard";
import { useQuestionTranslations, useQuizLang } from "../../services/quiz/quizTranslationService";
import type { PublicQuizQuestion, SubmitAnswerResult, SubmitHotspotAnswerResult, QuizPlayerSettings, QuizCertificate, AnswerReviewQuestion, MyQuizResult } from "../../types/quiz";

const DEFAULT_REVIEW_VISIBLE_SECONDS = 5 * 60;

interface LocationState {
  participantId?: string;
  quizTitle?: string;
}

export default function QuizPlayPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = (location.state as LocationState | null) ?? {};

  // A player doesn't need a live feed of every other player (it made traffic grow with the
  // square of the class size); the final leaderboard is fetched once when the quiz ends.
  const { session, connected } = useQuizSessionRealtime(sessionId ?? null, supabaseQuizPlayer, { watchParticipants: false });
  const [participants, setParticipants] = useState<Awaited<ReturnType<typeof listParticipants>>>([]);
  // Database time — a phone whose clock is fast no longer starts each question with seconds already gone.
  const serverNow = useServerClock(supabaseQuizPlayer);

  const [participantId, setParticipantId] = useState<string | null>(locationState.participantId ?? null);
  const [question, setQuestion] = useState<PublicQuizQuestion | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);
  // set while the host has paused this player
  const [hostPause, setHostPause] = useState<{ reason: string | null } | null>(null);
  const [feedback, setFeedback] = useState<SubmitAnswerResult | null>(null);
  const [hotspotFeedback, setHotspotFeedback] = useState<SubmitHotspotAnswerResult | null>(null);
  const [myTap, setMyTap] = useState<{ x: number; y: number } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [playerSettings, setPlayerSettings] = useState<QuizPlayerSettings | null>(null);
  const [certificate, setCertificate] = useState<QuizCertificate | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [reviewQuestions, setReviewQuestions] = useState<AnswerReviewQuestion[] | null>(null);
  // The answer paper is released / hidden by the trainer: what the trainee's screen may show right now (kept fresh by a small watcher)
  const [paper, setPaper] = useState<{ mode: string; released: boolean; releasedAt: string | null; minutes: number | null } | null>(null);
  const [paperTick, setPaperTick] = useState(0);
  const [retryOpen, setRetryOpen] = useState(false);
  const [reviewSecondsLeft, setReviewSecondsLeft] = useState(DEFAULT_REVIEW_VISIBLE_SECONDS);
  const [myResult, setMyResult] = useState<MyQuizResult | null>(null);
  const [myRank, setMyRank] = useState<number | null>(null);
  // the admin decides whether the answer paper may be downloaded (asked only while the paper is on screen)
  const [canDownloadPaper, setCanDownloadPaper] = useState(false);
  const [paperDownloading, setPaperDownloading] = useState(false);
  const [paperDownloadError, setPaperDownloadError] = useState("");
  const [endStep, setEndStep] = useState<"splash" | "details">("splash");
  const [justReconnected, setJustReconnected] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  // Shown instead of an endless "Recording your answer…" when the answer could not be sent.
  const [submitProblem, setSubmitProblem] = useState<string | null>(null);
  // "Move ahead": when the trainer allows it, a player who presses Next is on their own (later) question. pos is where this
  // player is (asked from the database, never worked out here); with the option off everything below uses the host's question.
  const [pos, setPos] = useState<QuizPosition | null>(null);
  const [movingNext, setMovingNext] = useState(false);
  const earlyNext = session?.allow_early_next === true;
  const viewIndex = earlyNext && pos ? pos.index : session?.current_question_index ?? 0;
  const viewStartedAt = earlyNext && pos ? pos.startedAt : session?.question_started_at ?? null;

  const questionStartedAt = useRef<number>(0);
  // the latest server start time of the question on screen, for the countdown below to read on every beat
  const startedAtRef = useRef<string | null>(null);
  startedAtRef.current = viewStartedAt;
  // set the moment an answer is sent (state alone lags a render behind), so the running countdown never sends a second, empty one
  const answeredRef = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endedHandled = useRef(false);
  // The question index this device last showed — lets a pause/resume (phase
  // goes question -> paused -> question, index unchanged) or a reconnect
  // re-fetch the SAME question without wiping the answer the employee
  // already gave, which used to make it look like the question repeated.
  const shownIndexRef = useRef<number | null>(null);
  // the trainer's chosen background behind the questions (a faded logo / image, and optionally this trainee's own name)
  const bgStyle = backgroundStyle(playerSettings?.bg, participants.find((p) => p.id === participantId)?.display_name);

  useEffect(() => {
    if (!sessionId) return;
    getPlayerSettings(sessionId)
      .then((s) => {
        setPlayerSettings(s);
        applyQuizFavicon(s.favicon_url);
      })
      .catch(() => {});
  }, [sessionId]);

  // Integrity check: flag it if the trainee's tab is backgrounded (app-switch, screen-off,
  // alt-tab) while a session they've joined is actually running — visible to the host
  // afterwards as a per-participant warning, never blocking or auto-failing anyone.
  useEffect(() => {
    if (!sessionId || !session || session.phase === "lobby" || session.phase === "ended") return;

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden" && sessionId) {
        flagTabSwitch(sessionId);
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [sessionId, session]);

  // Recover participantId after a page refresh (router state is lost on reload).
  useEffect(() => {
    if (participantId || !sessionId) return;
    (async () => {
      const { data } = await supabaseQuizPlayer.auth.getUser();
      const uid = data.user?.id;
      if (!uid) {
        navigate(ROUTES.QUIZ_JOIN, { replace: true });
        return;
      }
      const rows = await listParticipants(sessionId, supabaseQuizPlayer);
      const mine = rows.find((p) => p.auth_user_id === uid);
      if (mine) {
        setParticipantId(mine.id);
        // Router state (participantId) only survives a normal navigation —
        // getting here at all means the page was reloaded mid-quiz, so a
        // quick "you're back, here's where things are" beats silently
        // dropping them onto whatever question happens to be live now.
        setJustReconnected(true);
        setTimeout(() => setJustReconnected(false), 4000);
      } else {
        navigate(ROUTES.QUIZ_JOIN, { replace: true });
      }
    })();
  }, [participantId, sessionId, navigate]);

  // Safety-net heartbeat — while a question is live, periodically tells the
  // server "I'm still here" (host's participant list shows this as presence)
  // and asks it to auto-advance if the current question's timer has already
  // expired. The host's own tab normally drives advancing, but that's a
  // single browser tab's setInterval; if it stalls (backgrounded, screen
  // locked, asleep), any participant's device still pings this and the
  // session keeps moving instead of getting stuck.
  useEffect(() => {
    if (!sessionId || session?.phase !== "question") return;
    // Jittered (±25%) so a whole room doesn't ping on the same beat, and idle
    // while this tab is in the background (a hidden tab is a poor safety net).
    const sid = sessionId;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      timer = setTimeout(() => {
        if (cancelled) return;
        if (document.visibilityState === "visible") void heartbeat(sid);
        schedule();
      }, 4000 * (0.75 + Math.random() * 0.5));
    }
    schedule();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, session?.phase]);

  useEffect(() => {
    if (!sessionId || !earlyNext || session?.phase !== "question") return;
    const sid = sessionId;
    let cancelled = false;
    async function load() {
      try {
        const p = await getMyQuizPosition(sid);
        if (!cancelled) {
          setPos((prev) => (prev && prev.index === p.index && prev.startedAt === p.startedAt && prev.finished === p.finished && prev.total === p.total ? prev : p));
        }
      } catch { /* the next refresh asks again */ }
    }
    void load();
    // A missed realtime message must never leave a player on a stale question.
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 6000);
    return () => { cancelled = true; clearInterval(t); };
  }, [sessionId, earlyNext, session?.phase, session?.current_question_index, session?.question_started_at]);

  // Has the host paused THIS player? Asked every few seconds (jittered, only while visible). The database refuses a paused
  // player's answers anyway — this is just the explanation on their screen.
  useEffect(() => {
    if (!sessionId || !session || (session.phase !== "question" && session.phase !== "lobby" && session.phase !== "paused")) return;
    const sid = sessionId;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function run() {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        try {
          const c = await getQuizMyControl(sid);
          if (!cancelled) setHostPause(c.stopped ? { reason: c.reason } : null);
        } catch { /* transient — the next check retries */ }
      }
      if (!cancelled) timer = setTimeout(() => { void run(); }, 3500 * (0.75 + Math.random() * 0.5));
    }
    void run();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, session?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sessionId || !session || session.phase !== "question") {
      setQuestion(null);
      return;
    }
    // with "move ahead" on, wait until we know which question THIS player is on; a player who has finished has none left
    if (earlyNext && !pos) return;
    if (earlyNext && pos?.finished) {
      setQuestion(null);
      return;
    }

    let cancelled = false;
    const isNewQuestion = shownIndexRef.current !== viewIndex;
    shownIndexRef.current = viewIndex;
    if (isNewQuestion) {
      setAnswered(false);
      answeredRef.current = false;
      setFeedback(null);
      setSelectedOptionId(null);
      setHotspotFeedback(null);
      setMyTap(null);
      setSubmitProblem(null);
      // Don't leave the PREVIOUS question on screen (answerable, with a fresh
      // "unanswered" state) while the new one is being fetched — that is how a
      // slow connection looked like "the question repeated" or "I got no question".
      setQuestion(null);
    }

    // The new question is fetched with a few retries: a single failed or empty
    // response used to leave this player stuck without a question until the next
    // one arrived, i.e. one silently missed question.
    (async () => {
      for (let attempt = 0; attempt < 6 && !cancelled; attempt++) {
        try {
          const q = await getCurrentQuestion(sessionId);
          if (cancelled) return;
          if (q) {
            setQuestion(q);
            questionStartedAt.current = Date.now();
            // Anchored off the server's question_started_at (database time) instead
            // of a fresh full timer — a device that reconnects mid-question sees the
            // actual time left.
            const elapsedSec = viewStartedAt
              ? Math.floor((serverNow() - new Date(viewStartedAt).getTime()) / 1000)
              : 0;
            setSecondsLeft(Math.max(0, q.timer_seconds - Math.max(0, elapsedSec)));
            if (isNewQuestion && playerSettings?.sound_enabled !== false) playTone("pop");
            return;
          }
        } catch {
          // fall through to the retry below
        }
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, session?.phase, viewIndex, earlyNext, pos !== null, pos?.finished]);

  // Re-syncs the countdown (without touching answered/feedback) whenever
  // question_started_at itself changes for the SAME question — e.g. a
  // resume that shifts it forward. Deliberately separate from the effect
  // above: that one also resets answered/feedback, which is correct for a
  // genuinely NEW question but would wrongly clear an already-submitted
  // answer if it re-ran just because the timer baseline moved. Matters
  // most for a device that missed the pause/resume's realtime events
  // entirely (was disconnected) and only catches up via a fresh session
  // fetch on reconnect, where phase/current_question_index can land back
  // on the same values that were already cached — the effect above
  // wouldn't re-run for that, leaving this device's own countdown racing
  // ahead of the real, server-tracked time and submitting "no answer"
  // early even though time technically remained.
  useEffect(() => {
    if (!sessionId || !session || session.phase !== "question" || !question || answered) return;
    questionStartedAt.current = Date.now();
    const elapsedSec = viewStartedAt
      ? Math.floor((serverNow() - new Date(viewStartedAt).getTime()) / 1000)
      : 0;
    setSecondsLeft(Math.max(0, question.timer_seconds - Math.max(0, elapsedSec)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewStartedAt]);

  useEffect(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (!question) return;

    // The circle keeps running after an answer too, so everyone sees the same clock until the question really ends.
    // The time left is worked out from the database's question start time on every beat, never by counting down: a phone that
    // sleeps, locks its screen or switches app would otherwise keep showing time it no longer has (the server stops taking
    // answers at the real end). Everyone's clock therefore agrees, whatever their device did in between.
    let shown = -1;
    tickRef.current = setInterval(() => {
      const startedAt = startedAtRef.current;
      const left = startedAt
        ? Math.max(0, Math.min(question.timer_seconds, question.timer_seconds - Math.floor((serverNow() - new Date(startedAt).getTime()) / 1000)))
        : Math.max(0, (shown < 0 ? question.timer_seconds : shown) - 1);
      if (left === shown) return;
      shown = left;
      setSecondsLeft(left);
      if (answeredRef.current) return; // already answered: only the clock moves
      if (left <= 0) {
        if (question.type === "hotspot") handleHotspotSubmit(null, null);
        else handleSubmit(null);
      } else if (left <= 6 && playerSettings?.sound_enabled !== false) {
        playTone("tick");
      }
    }, 250);

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question]);

  useEffect(() => {
    if (!sessionId || session?.phase !== "ended" || endedHandled.current) return;
    endedHandled.current = true;
    setEndStep("splash");

    setShowConfetti(true);
    const confettiTimer = setTimeout(() => setShowConfetti(false), 4000);

    listParticipants(sessionId, supabaseQuizPlayer).then(setParticipants).catch(() => {});

    return () => clearTimeout(confettiTimer);
  }, [sessionId, session?.phase]);

  // The result itself. The trainer may switch it off, or on again, even after the quiz has ended.
  const resultHidden = session?.hide_trainee_result === true;
  useEffect(() => {
    if (!sessionId || session?.phase !== "ended") return;
    if (resultHidden) {
      setMyResult(null);
      setMyRank(null);
      setCertificate(null);
      setRetryOpen(false);
      return;
    }
    getMyResult(sessionId).then(setMyResult);
    getMyRank(sessionId).then(setMyRank).catch(() => {});
    issueMyCertificate(sessionId)
      .then(setCertificate)
      .catch(() => {
        // not a passing score — no certificate to offer, that's fine
      });
  }, [sessionId, session?.phase, resultHidden]);

  // The trainer may switch certificates on (or widen who gets them) after the quiz has ended: a passed trainee's screen asks again.
  useEffect(() => {
    if (!sessionId || session?.phase !== "ended" || certificate || myResult?.grade !== "PASS") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") issueMyCertificate(sessionId).then(setCertificate).catch(() => {});
    }, QUIZ_CERTIFICATE_RETRY_SECONDS * 1000 * (0.8 + Math.random() * 0.4));
    return () => clearInterval(timer);
  }, [sessionId, session?.phase, certificate, myResult?.grade]);

  // The answer paper: follow the trainer's release / hide (and the optional timer) while this result screen is open.
  useEffect(() => {
    if (!sessionId || session?.phase !== "ended") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function pull() {
      try {
        const s = await getSession(sessionId!, supabaseQuizPlayer);
        if (!cancelled && s) setPaper({ mode: s.paper_mode ?? "auto", released: !!s.paper_released, releasedAt: s.paper_released_at ?? null, minutes: s.paper_minutes ?? null });
      } catch { /* try again on the next beat */ }
      if (!cancelled) timer = setTimeout(pull, QUIZ_PAPER_WATCH_SECONDS * 1000 * (0.8 + Math.random() * 0.4));
    }
    void pull();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, session?.phase]);

  // a released paper with a timer leaves by itself: tick once a second only while such a timer runs
  const paperMode = paper?.mode ?? session?.paper_mode ?? "auto";
  const paperExpiresAt = paper?.released && paper.releasedAt && paper.minutes ? new Date(paper.releasedAt).getTime() + paper.minutes * 60000 : null;
  useEffect(() => {
    if (paperExpiresAt === null) return;
    const t = setInterval(() => setPaperTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [paperExpiresAt]);
  void paperTick;
  const paperVisible = session?.phase === "ended" && !session.hide_trainee_result && (paperMode === "auto" || (paperMode === "release" && !!paper?.released && (paperExpiresAt === null || serverNow() < paperExpiresAt)));

  useEffect(() => {
    if (!sessionId || session?.phase !== "ended") return;
    if (!paperVisible) { setReviewQuestions(null); return; }
    let cancelled = false;
    getMyAnswerReview(sessionId).then((r) => { if (!cancelled) setReviewQuestions(r); }).catch(() => {});
    return () => { cancelled = true; };
  }, [sessionId, session?.phase, paperVisible]);

  useEffect(() => {
    if (!sessionId || !paperVisible) { setCanDownloadPaper(false); return; }
    let cancelled = false;
    getPaperDownloadAllowed(sessionId).then((ok) => { if (!cancelled) setCanDownloadPaper(ok); });
    return () => { cancelled = true; };
  }, [sessionId, paperVisible]);

  // Once the trainee moves past the splash into their certificate/answer review,
  // this screen auto-closes back to the Join Quiz page after a few minutes —
  // admin-configurable in Quiz Settings, defaulting to 5 if never set.
  useEffect(() => {
    if (endStep !== "details") return;
    const closeSeconds = (playerSettings?.result_close_minutes ?? 5) * 60;
    setReviewSecondsLeft(closeSeconds);
    const t = setInterval(() => {
      setReviewSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          navigate(ROUTES.QUIZ_JOIN, { replace: true });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [endStep, navigate, playerSettings?.result_close_minutes]);

  // Sends an answer, retrying brief network failures. A refusal from the server (time is up,
  // not the current question) is final and is explained to the player instead of failing silently.
  async function sendWithRetry<T>(send: () => Promise<T>): Promise<T | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await send();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (/time is up|not the current one|no longer accepting|not a participant/i.test(msg)) {
          setSubmitProblem("Your answer arrived after the time for this question was over, so it was not counted.");
          return null;
        }
        if (attempt < 2) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    setSubmitProblem("Your answer could not be sent — check your internet connection.");
    return null;
  }

  /** "Next question": moves only THIS player on. A refusal (answer first / paused / switched off) just re-asks where we are. */
  async function handleMoveNext() {
    if (!sessionId || !pos || movingNext) return;
    setMovingNext(true);
    try {
      const r = await moveAhead(sessionId, pos.index);
      setPos({ ...pos, index: r.index, startedAt: r.startedAt, finished: r.finished });
    } catch {
      try { setPos(await getMyQuizPosition(sessionId)); } catch { /* the periodic refresh will catch up */ }
    } finally {
      setMovingNext(false);
    }
  }

  // With "move ahead" on, a player whose own question time is over goes on to their next question BY THEMSELVES (after a short
  // pause to read the result) - pressing Next is only for those who finish early. The database allows it once the time is up;
  // if it refuses (clock a hair off) it is simply tried again a few seconds later until the position changes.
  const moveNextRef = useRef(handleMoveNext);
  moveNextRef.current = handleMoveNext;
  const lastAutoTry = useRef(0);
  useEffect(() => {
    if (!earlyNext || !pos || pos.finished || !question || !viewStartedAt || session?.phase !== "question") return;
    if (question.question_index !== pos.index) return;
    const deadline = new Date(viewStartedAt).getTime() + (question.timer_seconds + QUIZ_AUTO_NEXT_PAUSE_SECONDS) * 1000;
    const t = setInterval(() => {
      if (serverNow() >= deadline && Date.now() - lastAutoTry.current > 3000) {
        lastAutoTry.current = Date.now();
        void moveNextRef.current();
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earlyNext, pos?.index, pos?.finished, question?.question_id, viewStartedAt, session?.phase]);

  async function handleSubmit(optionId: string | null) {
    if (!sessionId || !question || answered || answeredRef.current) return;
    answeredRef.current = true;
    setAnswered(true);
    setSelectedOptionId(optionId);

    const responseTimeMs = Date.now() - questionStartedAt.current;
    const result = await sendWithRetry(() => submitAnswer(sessionId, question.question_id, optionId, responseTimeMs));
    if (result) {
      setFeedback(result);
      if (playerSettings?.sound_enabled !== false && session?.reveal_answers !== false) playTone(result.is_correct ? "correct" : "wrong");
    }
  }

  async function handleHotspotSubmit(x: number | null, y: number | null) {
    if (!sessionId || !question || answered || answeredRef.current) return;
    answeredRef.current = true;
    setAnswered(true);
    setMyTap(x !== null && y !== null ? { x, y } : null);

    const responseTimeMs = Date.now() - questionStartedAt.current;
    const result = await sendWithRetry(() => submitHotspotAnswer(sessionId, question.question_id, x, y, responseTimeMs));
    if (result) {
      setHotspotFeedback(result);
      if (playerSettings?.sound_enabled !== false && session?.reveal_answers !== false) playTone(result.is_correct ? "correct" : "wrong");
    }
  }

  // the Hindi version, for the questions the trainer wrote one for (the English text is what the server sends)
  const lang = useQuizLang();
  const ended = session?.phase === "ended";
  const translationIds = ended
    ? (reviewQuestions ?? []).flatMap((q) => q.options.map((o) => o.option_id))
    : question ? [question.question_id, ...question.options.map((o) => o.option_id)] : [];
  const tr = useQuestionTranslations(sessionId, translationIds, ended ? "ended" : "live");
  const hi = lang === "hi";

  // lobby: the trainer's wait music (frozen into the session at launch) and, if set, the start countdown
  const [musicOn, setMusicOn] = useState(true);
  const inLobby = session?.phase === "lobby";
  const lobbyMusic = useLobbyMusic({
    active: inLobby,
    on: musicOn,
    choice: session?.lobby_music ?? "off",
    url: session?.lobby_music_url,
    volume: session?.lobby_music_volume ?? 60,
  });
  const startAt = inLobby && session?.scheduled_start_at ? new Date(session.scheduled_start_at).getTime() : null;
  const [, setLobbyTick] = useState(0);
  useEffect(() => {
    if (startAt === null) return;
    const t = setInterval(() => setLobbyTick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [startAt]);
  const lobbySecondsLeft = startAt === null ? null : Math.max(0, Math.ceil((startAt - serverNow()) / 1000));

  if (!session) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-500" style={bgStyle}>Loading…</div>;
  }

  if (session.phase === "lobby") {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4 px-6 text-center" style={bgStyle}>
        {playerSettings?.brand_logo_url && (
          <img src={playerSettings.brand_logo_url} alt="" className="h-16 w-16 object-contain rounded-xl" />
        )}
        <div className="h-8 w-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
        {lobbySecondsLeft !== null ? (
          <>
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">The quiz starts in</div>
            <div className="font-mono text-6xl font-black text-amber-400">
              {lobbySecondsLeft > 0
                ? `${Math.floor(lobbySecondsLeft / 60)}:${String(lobbySecondsLeft % 60).padStart(2, "0")}`
                : "0:00"}
            </div>
            <div className="text-sm text-slate-300">{lobbySecondsLeft > 0 ? "Stay on this screen — it starts by itself." : "Starting…"}</div>
          </>
        ) : (
          <div className="text-lg font-semibold text-white">Waiting for trainer to start…</div>
        )}
        <div className="text-sm text-slate-400">{locationState.quizTitle}</div>
        {session.lobby_music && session.lobby_music !== "off" && (
          <LobbyMusicPlayer on={musicOn} onToggle={() => setMusicOn((v) => !v)} blocked={lobbyMusic.blocked} onPlayNow={lobbyMusic.playNow} />
        )}
        {!connected && <div className="text-xs font-bold text-red-400 animate-pulse">⚠ Reconnecting…</div>}
      </div>
    );
  }

  if (earlyNext && session.phase === "question" && pos?.finished) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-center px-6" style={bgStyle}>
        <div className="max-w-sm space-y-3">
          <div className="text-6xl">🎉</div>
          <div className="text-xl font-bold text-white">You have answered every question</div>
          <p className="text-sm text-slate-300">Waiting for the others to finish. Your result appears when the quiz ends — please stay on this screen.</p>
        </div>
      </div>
    );
  }

  if (hostPause && session.phase !== "ended") {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-center px-6" style={bgStyle}>
        <div className="max-w-sm space-y-3">
          <div className="text-6xl">⏸</div>
          <div className="text-xl font-bold text-white">You are paused</div>
          <p className="text-sm text-slate-300">The host has paused you. Please stay on this screen — you can play again when they resume you. The quiz keeps going for everyone else.</p>
          {hostPause.reason && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">“{hostPause.reason}”</p>}
        </div>
      </div>
    );
  }

  if (session.phase === "paused") {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-center px-6" style={bgStyle}>
        <div>
          <div className="text-3xl mb-2">⏸</div>
          <div className="text-lg font-semibold text-white">Quiz paused by trainer</div>
        </div>
      </div>
    );
  }

  if (session.phase === "ended" && session.hide_trainee_result) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-3 px-6 text-center" style={bgStyle}>
        <div className="text-5xl">✅</div>
        <div className="text-2xl font-extrabold text-white">Quiz complete</div>
        <div className="text-sm text-slate-300 max-w-xs">Your answers have been submitted. Your trainer will share the result.</div>
      </div>
    );
  }

  if (session.phase === "ended") {
    // Marks-based rank (correct answers, tie broken by speed) — deliberately
    // NOT the gamified "score" the in-quiz leaderboard sidebar uses, which
    // stays purely for fun and has no bearing on the trainee's actual result.
    const ranked = rankByMarks(participants);
    const myIndex = ranked.findIndex((p) => p.id === participantId);
    // the server's place is the true one (with random questions this device cannot work it out); the list order is the fallback
    const rank = myRank ?? myIndex + 1;
    const reviewMins = Math.floor(reviewSecondsLeft / 60);
    const reviewSecs = reviewSecondsLeft % 60;

    const resultTitle =
      myResult?.grade === "PASS"
        ? playerSettings?.result_pass_title || "🏆 Champion!"
        : myResult?.grade === "NEED_IMPROVEMENT"
          ? playerSettings?.result_improve_title || "📈 Need Improvement"
          : myResult?.grade === "FAIL"
            ? playerSettings?.result_fail_title || "💪 Keep Practicing"
            : rank === 1
              ? "You Won! 🎉"
              : "Well Done!";
    const resultMessage =
      myResult?.grade === "PASS"
        ? playerSettings?.result_pass_message
        : myResult?.grade === "NEED_IMPROVEMENT"
          ? playerSettings?.result_improve_message
          : myResult?.grade === "FAIL"
            ? playerSettings?.result_fail_message
            : null;

    // one of the three best passing results: the trainer's own top-rank heading and message
    const rankTitle = rankTitleFor(
      rank,
      myResult?.grade,
      { enabled: playerSettings?.rank_titles_enabled !== false, titles: parseRankTitles(playerSettings?.rank_titles) },
      !!session.open_link_id
    );

    // the choice questions this trainee missed (a hotspot cannot be re-tried here)
    const mistakes: RetryQuestion[] = (reviewQuestions ?? [])
      .filter((q) => q.type !== "hotspot" && q.options.length > 0 && !q.options.some((o) => o.was_chosen && o.is_correct))
      .map((q) => {
        const qid = tr.questionIdOfOptions(q.options.map((o) => o.option_id));
        return {
          key: String(q.question_index),
          text: (hi && qid && tr.question(qid)) || q.question_text,
          explanation: (hi && qid && tr.explanation(qid)) || q.explanation || undefined,
          options: q.options.map((o) => ({ id: o.option_id, text: (hi && tr.option(o.option_id)) || o.option_text, correct: o.is_correct })),
        };
      });

    const commonStyles = (
      <style>{`
        @keyframes quiz-pop-in {
          0% { transform: scale(0.6); opacity: 0; }
          70% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); }
        }
        @keyframes quiz-glow {
          0%, 100% { text-shadow: 0 0 20px rgba(251,191,36,0.55); }
          50% { text-shadow: 0 0 44px rgba(251,191,36,0.9); }
        }
      `}</style>
    );

    // the topper (rank 1, passed, not an open-link attempt) gets the trainer's topper music on this phone - one card for both end screens
    const isTopper = myResult?.grade === "PASS" && rank === 1 && !session.open_link_id;
    const topperCard = isTopper ? <div className="fixed bottom-3 inset-x-3 z-40 flex justify-center"><TopperMusicCard kind="quiz" sessionId={session.id} /></div> : null;

    if (endStep === "splash") {
      return (
        <>
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-5 px-6 text-center" style={bgStyle}>
          {showConfetti && <QuizConfetti />}
          {commonStyles}
          <div className="flex flex-col items-center gap-1 animate-[quiz-pop-in_0.5s_ease-out]">
            <div className="text-6xl">{MEDALS[rank - 1] ?? "🎖️"}</div>
            <div className="text-2xl mt-1">🏆</div>
            <div className="text-2xl font-extrabold text-white mt-2">{rankTitle?.title || resultTitle}</div>
            <div className="text-6xl font-black text-amber-400 mt-2 animate-[quiz-glow_2s_ease-in-out_infinite]">
              {myResult ? `${myResult.percent_correct}%` : "…"}
            </div>
            {(rankTitle?.message || resultMessage) && <div className="text-sm text-slate-300 max-w-xs mt-2">{rankTitle?.message || resultMessage}</div>}
          </div>
          <button
            onClick={() => setEndStep("details")}
            className="mt-2 bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold rounded-full px-10 py-3.5 text-lg shadow-lg shadow-amber-500/20"
          >
            Let's Go! 🚀
          </button>
        </div>
        {topperCard}
        </>
      );
    }

    return (
      <>
      <div className="min-h-screen bg-slate-950 flex flex-col items-center gap-3 px-6 py-10 text-center overflow-y-auto" style={bgStyle}>
        {commonStyles}
        <div className="text-xs font-mono text-amber-400">
          Closing in {reviewMins}:{String(reviewSecs).padStart(2, "0")}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl px-8 py-5">
          <div className="text-xs text-slate-500 uppercase tracking-widest mb-1">Your Result</div>
          <div className="text-4xl font-mono font-bold text-amber-400">{myResult?.percent_correct ?? 0}%</div>
          <div className="text-xs text-slate-500 mt-1">
            {myResult?.correct_count ?? 0}/{myResult?.total_questions ?? 0} correct
            {myResult?.marks_obtained != null && myResult.total_marks !== myResult.total_questions && ` · ${myResult.marks_obtained}/${myResult.total_marks} marks`}
            {rank > 0 && ` · Rank #${rank} of ${ranked.length}`}
          </div>
        </div>

        {certificate && <QuizCertificateButton cert={certificate} />}

        {mistakes.length > 0 && (
          <button
            type="button"
            onClick={() => setRetryOpen(true)}
            className="w-full max-w-lg mt-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm py-3"
          >
            🔁 Practice my {mistakes.length} mistake{mistakes.length === 1 ? "" : "s"}
          </button>
        )}
        {retryOpen && <RetryMistakes questions={mistakes} onClose={() => setRetryOpen(false)} />}

        {paperMode === "release" && !paperVisible && (
          <div className="w-full max-w-lg mt-4 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 px-4 py-3 text-left text-sm text-slate-400">
            📄 {paper?.released ? "Your answer paper is closed now." : "Your answer paper will appear here when your trainer shares it."}
          </div>
        )}
        {paperVisible && paperMode === "release" && paperExpiresAt !== null && (
          <div className="w-full max-w-lg mt-4 text-left text-xs font-semibold text-amber-300">
            ⏳ Your answer paper closes in {Math.max(0, Math.floor((paperExpiresAt - serverNow()) / 60000))}:{String(Math.max(0, Math.floor(((paperExpiresAt - serverNow()) % 60000) / 1000))).padStart(2, "0")}
          </div>
        )}
        {reviewQuestions && reviewQuestions.length > 0 && (
          <div className="w-full max-w-lg mt-4 text-left">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-sm font-semibold text-white">📋 Your Answer Sheet</div>
              <div className="flex items-center gap-2">
                {canDownloadPaper && (
                  <button
                    type="button"
                    disabled={paperDownloading}
                    onClick={async () => {
                      setPaperDownloading(true);
                      setPaperDownloadError("");
                      try {
                        const { downloadMyPaperPdf } = await import("../../components/quiz/quizPdfExport");
                        const gradeText = myResult?.grade === "PASS" ? "Passed" : myResult?.grade === "NEED_IMPROVEMENT" ? "Need improvement" : myResult?.grade === "FAIL" ? "Not passed" : "";
                        const marks = myResult?.marks_obtained != null && myResult.total_marks ? `${myResult.marks_obtained} / ${myResult.total_marks} marks · ` : "";
                        const summary = myResult ? `${marks}${Math.round(myResult.percent_correct)}%${gradeText ? ` · ${gradeText}` : ""}` : "";
                        const paperData: MyPaper = {
                          title: locationState.quizTitle || "Quiz",
                          name: participants.find((p) => p.id === participantId)?.display_name ?? "",
                          dateText: new Date().toLocaleDateString(),
                          summary,
                          questions: reviewQuestions.map((q) => {
                            const qid = tr.questionIdOfOptions(q.options.map((o) => o.option_id));
                            return {
                              text: (hi && qid && tr.question(qid)) || q.question_text,
                              explanation: (hi && qid && tr.explanation(qid)) || q.explanation || "",
                              type: q.type,
                              options: q.options.map((o) => ({ text: (hi && tr.option(o.option_id)) || o.option_text, is_correct: o.is_correct, was_chosen: o.was_chosen })),
                              hotspot: q.hotspot
                                ? { image_url: q.hotspot.image_url, zones: effectiveZones({ hotspot_zones: q.hotspot.hotspot_zones, target_x: q.hotspot.target_x, target_y: q.hotspot.target_y, target_radius: q.hotspot.target_radius }), click_x: q.hotspot.click_x, click_y: q.hotspot.click_y, is_correct: q.hotspot.is_correct }
                                : null,
                            };
                          }),
                        };
                        await downloadMyPaperPdf(paperData);
                      } catch {
                        setPaperDownloadError("Could not make the PDF. Please try again.");
                      } finally {
                        setPaperDownloading(false);
                      }
                    }}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-amber-400 disabled:opacity-60"
                  >
                    {paperDownloading ? "Making PDF…" : "⬇ Download PDF"}
                  </button>
                )}
                {tr.any && <LanguageToggle />}
              </div>
            </div>
            {paperDownloadError && <div className="mb-2 text-xs font-semibold text-red-400">{paperDownloadError}</div>}
            <div className="flex flex-col gap-3 pb-6">
              {reviewQuestions.map((q) => {
                const qid = tr.questionIdOfOptions(q.options.map((o) => o.option_id));
                const qText = (hi && qid && tr.question(qid)) || q.question_text;
                const qExplanation = (hi && qid && tr.explanation(qid)) || q.explanation;
                return (
                <div key={q.question_index} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="text-sm font-semibold text-white mb-2">
                    Q{q.question_index + 1}. {qText}
                  </div>
                  {q.type === "hotspot" && q.hotspot ? (
                    q.hotspot.image_url && (
                      <div className="-mx-4">
                        <HotspotPlayer
                          imageUrl={q.hotspot.image_url}
                          disabled
                          onTap={() => {}}
                          zones={effectiveZones({ hotspot_zones: q.hotspot.hotspot_zones, target_x: q.hotspot.target_x, target_y: q.hotspot.target_y, target_radius: q.hotspot.target_radius })}
                          markers={[
                            ...(!q.hotspot.is_correct && q.hotspot.click_x !== null && q.hotspot.click_y !== null
                              ? [{ x: q.hotspot.click_x, y: q.hotspot.click_y, correct: false }]
                              : []),
                          ]}
                        />
                      </div>
                    )
                  ) : (
                  <div className="flex flex-col gap-1.5">
                    {q.options.map((opt) => (
                      <div
                        key={opt.option_id}
                        className={`text-xs rounded-lg px-3 py-2 border ${
                          opt.is_correct
                            ? "border-emerald-500 bg-emerald-500/10 text-emerald-300"
                            : opt.was_chosen
                              ? "border-red-500 bg-red-500/10 text-red-300"
                              : "border-slate-700 text-slate-400"
                        }`}
                      >
                        {(hi && tr.option(opt.option_id)) || opt.option_text}
                        {opt.is_correct ? " ✓" : opt.was_chosen ? " ✗ (your answer)" : ""}
                      </div>
                    ))}
                  </div>
                  )}
                  {qExplanation && <div className="text-xs text-slate-500 mt-2 italic">{qExplanation}</div>}
                </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      {topperCard}
      </>
    );
  }

  if (!question) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-500" style={bgStyle}>Loading question…</div>;
  }

  const fallbackColors = [
    { box: "#e11d48", font: "#fff" },
    { box: "#2563eb", font: "#fff" },
    { box: "#f59e0b", font: "#fff" },
    { box: "#16a34a", font: "#fff" },
  ];
  const colors = playerSettings?.option_colors?.length ? playerSettings.option_colors : fallbackColors;
  const fontSize = playerSettings?.option_font_size ?? 16;

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col" style={bgStyle}>
      {!connected && (
        <div className="bg-red-500 text-white text-center text-xs font-bold py-1.5 animate-pulse">
          ⚠ Reconnecting… you may be behind — hold on
        </div>
      )}
      {justReconnected && (
        <div className="bg-amber-400 text-amber-950 text-center text-xs font-bold py-1.5">
          🔄 Reconnected — you're on Question {question.question_index + 1} of {question.total_questions}
        </div>
      )}
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-800">
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
          Q{question.question_index + 1} of {question.total_questions}
        </span>
        <div className="flex items-center gap-2">
          {(tr.question(question.question_id) || question.options.some((o) => tr.option(o.option_id))) && <LanguageToggle />}
          <button
            onClick={() => setShowCalc((v) => !v)}
            className={`h-9 w-9 rounded-full border flex items-center justify-center text-base ${showCalc ? "bg-violet-600 border-violet-500 text-white" : "bg-slate-800 border-slate-700 text-slate-300"}`}
            aria-label="Toggle calculator"
          >
            🧮
          </button>
          {/* a ring that empties as the time runs out, green -> amber -> red, so the time left reads at a glance */}
          {(() => {
            const total = Math.max(1, question.timer_seconds);
            const frac = Math.max(0, Math.min(1, secondsLeft / total));
            const ringColor = frac > 0.5 ? "#34d399" : frac > 0.25 ? "#fbbf24" : "#ef4444";
            const R = 20;
            const C = 2 * Math.PI * R;
            return (
              <span
                className={`relative h-12 w-12 shrink-0 flex items-center justify-center font-mono font-bold ${secondsLeft <= 5 ? "text-red-400 animate-pulse" : "text-white"}`}
                role="timer"
                aria-label={`${secondsLeft} seconds left`}
              >
                <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="24" cy="24" r={R} fill="none" stroke="#334155" strokeWidth="3" />
                  <circle
                    cx="24" cy="24" r={R} fill="none" stroke={ringColor} strokeWidth="3" strokeLinecap="round"
                    strokeDasharray={C} strokeDashoffset={C * (1 - frac)}
                    style={{ transition: "stroke-dashoffset 0.3s linear, stroke 0.3s" }}
                  />
                </svg>
                <span className="relative">{secondsLeft}</span>
              </span>
            );
          })()}
        </div>
      </div>

      <ExamCalculator open={showCalc} onClose={() => setShowCalc(false)} />

      {sessionId && !session.hide_trainee_result && <LiveTopCard sessionId={sessionId} config={playerSettings?.live_top} />}

      <div className="flex-1 flex flex-col">
        <div className="px-6 py-8 text-center text-lg font-semibold text-white">{(hi && tr.question(question.question_id)) || question.question_text}</div>

        {question.type === "hotspot" ? (
          question.image_url && (
            <HotspotPlayer
              imageUrl={question.image_url}
              disabled={answered}
              onTap={(x, y) => handleHotspotSubmit(x, y)}
              zones={hotspotFeedback && session.reveal_answers !== false ? effectiveZones(hotspotFeedback) : undefined}
              markers={hotspotFeedback && session.reveal_answers !== false && !hotspotFeedback.is_correct && myTap ? [{ x: myTap.x, y: myTap.y, correct: false }] : undefined}
            />
          )
        ) : (
        <div className="px-4 grid grid-cols-1 gap-3">
          {question.options.map((opt, i) => {
            const c = colors[i % colors.length];
            const isSelected = selectedOptionId === opt.option_id;
            const isCorrectReveal = answered && session.reveal_answers !== false && feedback && opt.option_id === feedback.correct_option_id;
            return (
              <button
                key={opt.option_id}
                disabled={answered}
                onClick={() => handleSubmit(opt.option_id)}
                style={{ backgroundColor: c.box, color: c.font, fontSize }}
                className={`rounded-2xl py-5 px-4 font-bold transition-opacity disabled:cursor-default ${
                  answered && !isSelected && !isCorrectReveal ? "opacity-30" : "opacity-100"
                } ${isCorrectReveal ? "ring-4 ring-white/70" : ""}`}
              >
                {(hi && tr.option(opt.option_id)) || opt.option_text}
              </button>
            );
          })}
        </div>
        )}

        {answered && (() => {
          const activeFeedback = question.type === "hotspot" ? hotspotFeedback : feedback;
          const hasAnswerAttempt = question.type === "hotspot" ? myTap !== null : selectedOptionId !== null;
          return (
          <div className="text-center mt-6 px-6">
            {activeFeedback && session.reveal_answers === false ? (
              <>
                {/* the trainer keeps right / wrong hidden until the results: only confirm that the answer was recorded */}
                <div className="text-3xl mb-1">{hasAnswerAttempt ? "🔒" : "⏰"}</div>
                <div className="font-bold text-white">{hasAnswerAttempt ? "Answer locked in" : "Time's up!"}</div>
              </>
            ) : activeFeedback ? (
              <>
                <div className="text-3xl mb-1">{activeFeedback.is_correct ? "✅" : hasAnswerAttempt ? "❌" : "⏰"}</div>
                <div className="font-bold text-white">
                  {activeFeedback.is_correct ? `Correct! +${activeFeedback.points_awarded}` : hasAnswerAttempt ? "Wrong answer" : "Time's up! Skipped"}
                </div>
                {!activeFeedback.is_correct && !hasAnswerAttempt && <div className="text-xs text-slate-400 mt-1">No answer given, so no marks for this one.</div>}
                {activeFeedback.explanation && (
                  <div className="text-sm text-slate-300 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 mt-3 max-w-md mx-auto text-left">
                    💡 {activeFeedback.explanation}
                  </div>
                )}
              </>
            ) : submitProblem ? (
              <div className="text-amber-300 text-sm max-w-xs mx-auto">⚠ {submitProblem}</div>
            ) : (
              <div className="text-slate-400 text-sm">Recording your answer…</div>
            )}
            {earlyNext && pos && !pos.finished ? (
              <div className="mt-4">
                <button
                  onClick={handleMoveNext}
                  disabled={movingNext}
                  className="rounded-2xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  {movingNext ? "…" : pos.index + 1 >= pos.total ? "Finish ✓" : "Next question →"}
                </button>
                <div className="text-xs text-slate-500 mt-2">…or just wait — it moves on by itself when the time is over.</div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 mt-2">Waiting for the next question…</div>
            )}
          </div>
          );
        })()}
      </div>
    </div>
  );
}
