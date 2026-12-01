import { useEffect, useState } from "react";
import LobbyMusicSettings from "../../components/quiz/LobbyMusicSettings";
import BulkLocationControl from "../../components/quiz/BulkLocationControl";
import { setQuizzesLocation } from "../../repositories/quiz/quizLocationRepository";
import { Link, useNavigate } from "react-router-dom";

import { ROUTES } from "../../constants/routes";
import { getCurrentQuizAdmin, canEditQuizContent } from "../../services/quiz/quizAdminSession";
import { listQuizzes, deleteQuiz, publishQuiz, unpublishQuiz, duplicateQuiz } from "../../services/quiz/quizService";
import { createExamSession, listExamSessions } from "../../repositories/exam/examAdminRepository";
import { purgePracticeSessions } from "../../repositories/quiz/quizSessionRepository";
import { listFoldersForCompany } from "../../repositories/quiz/quizResultFolderRepository";
import { getSettings, saveSettings } from "../../repositories/quiz/quizSettingsRepository";
import type { Quiz, ChampMusic, HotspotFeedbackSize } from "../../types/quiz";
import type { ExamSession } from "../../types/exam";
import { useQuizLocation, matchesQuizLocation, locationName } from "../../services/quiz/quizLocationStore";
import QuizDownloadMenu from "../../components/quiz/QuizDownloadMenu";
import { loadExportQuiz } from "../../services/quiz/quizExportService";
import { OwnerLockBadge } from "../../components/shared/OwnerLocked";

type StartMode = "now" | "in" | "at";

function sessionLabel(s: ExamSession): string {
  const now = Date.now();
  if (s.finished_at) return "Finished";
  if (now < new Date(s.opens_at).getTime()) return "Waiting to start";
  if (now >= new Date(s.deadline_at).getTime()) return "Closing";
  return "Running";
}

/** Exams tab - the paper-style tests. Content is edited in the same builder as Live Quiz questions; this page starts, and reopens, the sessions. */
export default function ExamListPage() {
  const admin = getCurrentQuizAdmin();
  const canEdit = canEditQuizContent();
  const navigate = useNavigate();
  const [exams, setExams] = useState<Quiz[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [openSessionsFor, setOpenSessionsFor] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});

  const [startTarget, setStartTarget] = useState<Quiz | null>(null);
  const [practiceStart, setPracticeStart] = useState(false);

  // practice runs the trainer has left are cleaned up here (they are also hidden from every list)
  useEffect(() => { void purgePracticeSessions(); }, []);
  const [durationText, setDurationText] = useState("60");
  const [startMode, setStartMode] = useState<StartMode>("now");
  const [startInMinutes, setStartInMinutes] = useState("5");
  const [startAtLocal, setStartAtLocal] = useState("");
  const [starting, setStarting] = useState(false);

  const [lobbyMusic, setLobbyMusic] = useState<ChampMusic>("builtin");
  const [lobbyMusicUrl, setLobbyMusicUrl] = useState("");
  const [lobbyMusicVolume, setLobbyMusicVolume] = useState(60);
  const [lobbyMusicSaving, setLobbyMusicSaving] = useState(false);
  const [lobbyMusicMessage, setLobbyMusicMessage] = useState("");

  const [revealAnswers, setRevealAnswers] = useState(true);
  const [feedbackSeconds, setFeedbackSeconds] = useState(3);
  const [feedbackSize, setFeedbackSize] = useState<HotspotFeedbackSize>("small");
  const [revealSaving, setRevealSaving] = useState(false);
  // exams ticked to be moved to a location
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [movingLocation, setMovingLocation] = useState(false);
  const [notice, setNotice] = useState("");
  const [revealMessage, setRevealMessage] = useState("");

  function refresh() {
    if (!admin) return;
    setLoading(true);
    listQuizzes(admin.company_id).then((all) => setExams(all.filter((q) => q.mode === "exam"))).finally(() => setLoading(false));
  }

  useEffect(refresh, [admin]);

  useEffect(() => {
    if (!admin) return;
    getSettings(admin.company_id).then((s) => {
      setLobbyMusic(s.exam_lobby_music);
      setLobbyMusicUrl(s.exam_lobby_music_url ?? "");
      setLobbyMusicVolume(s.exam_lobby_music_volume);
      setRevealAnswers(s.exam_reveal_answers);
      setFeedbackSeconds(s.exam_hotspot_feedback_seconds);
      setFeedbackSize(s.exam_hotspot_feedback_size);
    }).catch(() => {});
  }, [admin]);

  async function handleMoveLocation(locationId: string | null) {
    if (selected.size === 0) return;
    setMovingLocation(true);
    setError("");
    try {
      await setQuizzesLocation([...selected], locationId);
      setNotice(`Moved ${selected.size} exam${selected.size === 1 ? "" : "s"} to ${locationId ? "📍 " + (locationName(locations, locationId) ?? "the location") : "no location"}.`);
      setSelected(new Set());
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not move the exams.");
    } finally {
      setMovingLocation(false);
    }
  }

  async function handleSaveReveal() {
    if (!admin) return;
    setRevealSaving(true);
    setRevealMessage("");
    try {
      await saveSettings(admin.company_id, {
        exam_reveal_answers: revealAnswers,
        exam_hotspot_feedback_seconds: feedbackSeconds,
        exam_hotspot_feedback_size: feedbackSize,
      });
      setRevealMessage("Saved.");
    } finally {
      setRevealSaving(false);
    }
  }

  async function handleSaveLobbyMusic() {
    if (!admin) return;
    setLobbyMusicSaving(true);
    setLobbyMusicMessage("");
    try {
      await saveSettings(admin.company_id, {
        exam_lobby_music: lobbyMusic,
        exam_lobby_music_url: lobbyMusicUrl.trim() || null,
        exam_lobby_music_volume: lobbyMusicVolume,
      });
      setLobbyMusicMessage("Saved.");
    } finally {
      setLobbyMusicSaving(false);
    }
  }

  const { locations, selectedId: locationFilter } = useQuizLocation();
  const filtered = exams.filter((q) => (q.title.toLowerCase().includes(search.toLowerCase()) || (q.code ?? "").toLowerCase().includes(search.toLowerCase())) && matchesQuizLocation(q.location_id, locationFilter));

  async function run(id: string, fn: () => Promise<unknown>, fallback: string) {
    setBusyId(id);
    setError("");
    try {
      await fn();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : fallback);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSessions(quizId: string) {
    if (openSessionsFor === quizId) {
      setOpenSessionsFor(null);
      return;
    }
    setOpenSessionsFor(quizId);
    setSessions([]);
    try {
      setSessions(await listExamSessions(quizId));
      if (admin) setFolderNames(Object.fromEntries((await listFoldersForCompany(admin.company_id)).map((f) => [f.id, f.name])));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load sessions.");
    }
  }

  function openStartDialog(q: Quiz, practice = false) {
    setPracticeStart(practice);
    setStartTarget(q);
    setDurationText(String(q.exam_duration_minutes ?? 60));
    setStartMode("now");
    setError("");
  }

  async function handleStart() {
    if (!startTarget) return;
    setStarting(true);
    setError("");
    try {
      const minutes = Number(durationText);
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) throw new Error("Enter the paper time in minutes (1 to 1440).");
      let startInSeconds: number | null = null;
      let startAt: Date | null = null;
      if (startMode === "in") {
        const m = Number(startInMinutes);
        if (!Number.isFinite(m) || m <= 0) throw new Error("Enter how many minutes from now the exam should start.");
        startInSeconds = Math.round(m * 60);
      } else if (startMode === "at") {
        if (!startAtLocal) throw new Error("Pick the date and time the exam should start.");
        startAt = new Date(startAtLocal);
        if (Number.isNaN(startAt.getTime())) throw new Error("That start date/time isn't valid.");
      }
      const session = await createExamSession(startTarget.id, { durationSeconds: Math.round(minutes * 60), startInSeconds, startAt, practice: practiceStart });
      setStartTarget(null);
      navigate(ROUTES.QUIZ_ADMIN_EXAM_HOST.replace(":sessionId", session.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the exam.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-white">Exams</h1>
          <p className="text-sm text-slate-400 mt-0.5">The whole paper on one screen, one timer, results shared by you when everyone is done.</p>
        </div>
        {canEdit && (
          <Link to={ROUTES.QUIZ_ADMIN_EXAM_NEW} className="text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-lg px-4 py-2">
            + New Exam
          </Link>
        )}
      </div>

      <LobbyMusicSettings
        title="🎵 Lobby Wait Music"
        description="Plays on a candidate's phone while they wait for the exam to open. Paste a URL to use your own track (e.g. a Hindi motivational tune you have the rights to) — the built-in option is a plain synthesized chime, not a real song. Press Play to hear it yourself before saving."
        choice={lobbyMusic}
        url={lobbyMusicUrl}
        volume={lobbyMusicVolume}
        onChange={(p) => {
          if (p.choice !== undefined) setLobbyMusic(p.choice);
          if (p.url !== undefined) setLobbyMusicUrl(p.url);
          if (p.volume !== undefined) setLobbyMusicVolume(p.volume);
        }}
        onSave={handleSaveLobbyMusic}
        saving={lobbyMusicSaving}
        message={lobbyMusicMessage}
        canEdit={canEdit}
      />

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">🎯 Instant Answer Feedback <OwnerLockBadge className="ml-2 normal-case" /></div>
        <p className="text-xs text-slate-500">Colors a trainee's answer green/red the moment they lock it in (mcq, true/false, and each hotspot tap) — never the running score or marks. This is the default for every exam you start; any single exam can override it in its own settings (Edit exam → “Tell candidates right / wrong while they answer”). Hidden answers are never sent to the phone.</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              disabled
              checked={revealAnswers}
              onChange={(e) => setRevealAnswers(e.target.checked)}
              className="h-4 w-4"
            />
            Show correct/wrong instantly
          </label>
          {revealAnswers && (
            <>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Hotspot label stays
                <input
                  disabled
                  type="number"
                  min={0}
                  max={60}
                  value={feedbackSeconds}
                  onChange={(e) => setFeedbackSeconds(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                  className="w-16 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-sm text-white outline-none focus:border-violet-500 disabled:opacity-50"
                />
                sec (0 = until next tap)
              </label>
              <select
                disabled
                className="rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white outline-none focus:border-violet-500 disabled:opacity-50"
                value={feedbackSize}
                onChange={(e) => setFeedbackSize(e.target.value as HotspotFeedbackSize)}
              >
                <option value="small">Small text</option>
                <option value="medium">Medium text</option>
                <option value="large">Large text</option>
              </select>
            </>
          )}
          {(
            <button
              onClick={handleSaveReveal}
              disabled
              className="text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-lg px-4 py-2"
            >
              💾 {revealSaving ? "Saving…" : "Save"}
            </button>
          )}
          {revealMessage && <span className="text-xs text-emerald-300">{revealMessage}</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {canEdit && filtered.length > 0 && (
          <button
            type="button"
            onClick={() => setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map((q) => q.id)))}
            className="text-xs font-semibold text-slate-300 hover:text-white border border-dashed border-slate-700 rounded-lg px-3 py-2"
          >
            {selected.size === filtered.length ? "Clear selection" : `Select all ${filtered.length} shown`}
          </button>
        )}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search exams or code…"
          className="w-full sm:max-w-xs rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-violet-500"
        />
      </div>

      {notice && <div className="text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">{notice}</div>}
      {error && <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">{error}</div>}

      {loading ? (
        <div className="text-slate-500 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-sm text-slate-500 border border-dashed border-slate-800 rounded-2xl py-12">
          {locationFilter
            ? "No exams in this location yet. Switch to “All locations” at the top, or build one here."
            : <>No exams yet. Click <span className="text-slate-300 font-semibold">+ New Exam</span> to build one.</>}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => (
            <div key={q.id} className={`bg-slate-900 border rounded-2xl p-4 space-y-3 ${selected.has(q.id) ? "border-violet-500" : "border-slate-800"}`}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                {canEdit && (
                  <input
                    type="checkbox"
                    checked={selected.has(q.id)}
                    onChange={() => setSelected((prev) => { const next = new Set(prev); if (next.has(q.id)) next.delete(q.id); else next.add(q.id); return next; })}
                    title="Tick to move to a location"
                    className="mt-1 h-4 w-4 accent-violet-500"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-white break-words"><span className="mr-2 inline-block rounded bg-slate-800 px-1.5 py-0.5 align-middle font-mono text-[11px] font-bold text-amber-300" title="Test code">{q.code}</span>{q.title}</p>
                  {locationName(locations, q.location_id) && (
                    <p className="text-[11px] font-semibold text-amber-300 mt-0.5">📍 {locationName(locations, q.location_id)}</p>
                  )}
                  <p className="text-xs text-slate-500 mt-0.5">
                    {q.exam_duration_minutes ?? 60} min · pass {q.passing_score_pct}% ·{" "}
                    <span className={q.status === "published" ? "text-emerald-400" : "text-amber-400"}>{q.status === "published" ? "Published" : "Draft"}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {q.status === "published" && canEdit && (
                    <button onClick={() => openStartDialog(q)} className="text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg px-3 py-1.5">
                      ▶ Start Exam
                    </button>
                  )}
                  {q.status === "published" && canEdit && (
                    <button
                      onClick={() => openStartDialog(q, true)}
                      className="text-xs font-semibold text-sky-300 hover:text-sky-200 border border-sky-500/50 rounded-lg px-3 py-1.5"
                      title="Try it out first: no shuffle, right/wrong shown, no certificate, and nothing is saved"
                    >
                      🧪 Practice
                    </button>
                  )}
                  <button onClick={() => toggleSessions(q.id)} className="text-xs font-semibold text-slate-300 border border-slate-700 hover:text-white rounded-lg px-3 py-1.5">
                    Sessions {openSessionsFor === q.id ? "▴" : "▾"}
                  </button>
                  <QuizDownloadMenu compact load={() => loadExportQuiz(q.id)} />
                  {canEdit && (
                    <Link
                      to={ROUTES.QUIZ_ADMIN_OPEN_LINK.replace(":quizId", q.id)}
                      className="text-xs font-semibold text-slate-300 border border-slate-700 hover:text-white rounded-lg px-3 py-1.5"
                      title="Let trainees start this exam themselves with a link — no PIN, own timer"
                    >
                      🔗 Open link
                    </Link>
                  )}
                  {canEdit && (
                    <>
                      <Link to={ROUTES.QUIZ_ADMIN_EXAM_EDIT.replace(":quizId", q.id)} className="text-xs font-semibold text-slate-300 border border-slate-700 hover:text-white rounded-lg px-3 py-1.5">
                        ✏️ Edit
                      </Link>
                      <button
                        disabled={busyId === q.id}
                        onClick={() => run(q.id, () => (q.status === "published" ? unpublishQuiz(q.id) : publishQuiz(q.id)), "Failed to update status.")}
                        className="text-xs font-semibold text-slate-300 border border-slate-700 hover:text-white disabled:opacity-50 rounded-lg px-3 py-1.5"
                      >
                        {q.status === "published" ? "Unpublish" : "Publish"}
                      </button>
                      <button
                        disabled={busyId === q.id}
                        onClick={() => run(q.id, () => duplicateQuiz(q.id, admin!.company_id, admin!.id), "Failed to duplicate.")}
                        className="text-xs font-semibold text-slate-300 border border-slate-700 hover:text-white disabled:opacity-50 rounded-lg px-3 py-1.5"
                      >
                        ⧉ Copy
                      </button>
                      <button
                        disabled={busyId === q.id}
                        onClick={() => { if (confirm("Delete this exam and all its sessions and results? This cannot be undone.")) void run(q.id, () => deleteQuiz(q.id), "Failed to delete."); }}
                        className="text-xs font-semibold text-red-300 border border-red-500/30 hover:bg-red-500/10 disabled:opacity-50 rounded-lg px-3 py-1.5"
                      >
                        🗑
                      </button>
                    </>
                  )}
                </div>
              </div>

              {openSessionsFor === q.id && (
                <div className="border-t border-slate-800 pt-3">
                  {sessions.length === 0 ? (
                    <p className="text-xs text-slate-500">No sessions run yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {sessions.map((s) => (
                        <Link
                          key={s.id}
                          to={ROUTES.QUIZ_ADMIN_EXAM_HOST.replace(":sessionId", s.id)}
                          className="flex items-center justify-between gap-3 text-xs bg-slate-800/60 hover:bg-slate-800 rounded-lg px-3 py-2"
                        >
                          <span className="text-slate-200">{new Date(s.created_at).toLocaleString()}</span>
                          <span className="text-slate-500">PIN {s.pin}{s.folder_id && folderNames[s.folder_id] ? ` · 📁 ${folderNames[s.folder_id]}` : ""}</span>
                          <span className={s.finished_at ? "text-slate-400" : "text-emerald-400"}>{sessionLabel(s)}{s.results_released ? " · results shared" : ""}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && selected.size >= 1 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900 border border-violet-500 rounded-2xl shadow-2xl p-4 w-[92%] max-w-lg space-y-2">
          <div className="flex items-center gap-3">
            <span className="text-sm text-white font-semibold flex-1">{selected.size} exam{selected.size === 1 ? "" : "s"} selected</span>
            <button onClick={() => setSelected(new Set())} className="text-xs text-slate-400 hover:text-white px-2">Clear</button>
          </div>
          <BulkLocationControl locations={locations} busy={movingLocation} onApply={(id) => void handleMoveLocation(id)} />
        </div>
      )}

      {startTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-sm font-bold text-white mb-1">{practiceStart ? "🧪 Practice" : "Start"}: {startTarget.title}</h3>
            <p className="text-xs text-slate-400 mb-4">Employees join with a PIN, see the whole paper, and share one timer.</p>
            {practiceStart && (
              <p className="text-xs text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-lg px-3 py-2 mb-4">
                Nothing is saved: right / wrong is shown, questions are not shuffled, no certificate, and it never appears in your results. It is deleted a few minutes after you press Back.
              </p>
            )}

            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Paper time (minutes)</label>
            <input
              type="number"
              min={1}
              max={1440}
              value={durationText}
              onChange={(e) => setDurationText(e.target.value)}
              className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white mb-4"
            />

            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Start</label>
            <div className="grid grid-cols-3 gap-2 mb-2">
              {([["now", "Now"], ["in", "In X min"], ["at", "At a time"]] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => setStartMode(mode)}
                  className={`text-xs font-semibold rounded-lg px-2 py-2 border-2 ${startMode === mode ? "border-red-500 bg-red-500/10 text-red-300" : "border-slate-700 text-slate-300 hover:border-slate-600"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {startMode === "in" && (
              <input type="number" min={0.5} step="any" value={startInMinutes} onChange={(e) => setStartInMinutes(e.target.value)} placeholder="minutes from now" className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white mb-2" />
            )}
            {startMode === "at" && (
              <input type="datetime-local" value={startAtLocal} onChange={(e) => setStartAtLocal(e.target.value)} className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white mb-2" />
            )}
            <p className="text-[11px] text-slate-500 mb-4">Until it starts, employees who join wait in a lobby. The paper time only starts counting when the exam opens.</p>

            {error && <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 mb-3">{error}</div>}

            <div className="flex gap-2">
              <button onClick={() => setStartTarget(null)} className="flex-1 text-sm font-semibold text-slate-300 border border-slate-700 rounded-lg px-4 py-2.5">Cancel</button>
              <button onClick={handleStart} disabled={starting} className="flex-1 text-sm font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-lg px-4 py-2.5">
                {starting ? "Starting…" : practiceStart ? "🧪 Start Practice" : "▶ Start Exam"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
