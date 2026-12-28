import { supabaseQuiz } from "../../lib/supabaseQuiz";
import type { QuizSession, QuizSessionPhase, QuizJoinMode, QuizSessionResultRow } from "../../types/quiz";
import type { SupabaseClient } from "@supabase/supabase-js";

function randomPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** Creates a lobby session with a fresh 6-digit PIN, retrying on the rare collision with another active PIN. */
export async function createSession(
  quizId: string,
  companyId: string,
  hostAdminId: string,
  joinMode: QuizJoinMode,
  questionOrder: string[] | null = null,
  revealAnswers = true,
  allowEarlyNext = false,
  isPractice = false,
  lobbyMusic: { choice: "builtin" | "custom" | "off"; url: string | null; volume: number } | null = null,
  /** Each player gets this many random questions of the quiz (null = all). Frozen into the session; each player's own set is drawn when they join. */
  pickCount: number | null = null
): Promise<QuizSession> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const pin = randomPin();
    const { data, error } = await supabaseQuiz
      .from("quiz_sessions")
      .insert({ quiz_id: quizId, company_id: companyId, host_admin_id: hostAdminId, pin, join_mode: joinMode, question_order: questionOrder, reveal_answers: revealAnswers, allow_early_next: allowEarlyNext, is_practice: isPractice, lobby_music: lobbyMusic?.choice ?? null, lobby_music_url: lobbyMusic?.url ?? null, lobby_music_volume: lobbyMusic?.volume ?? null, pick_count: pickCount })
      .select()
      .single();

    if (!error) return data;
    // 23505 = unique_violation — another active session already holds this PIN, try again.
    if (error.code !== "23505") {
      console.error("[quizSessionRepository] createSession:", error);
      throw new Error(error.message);
    }
  }

  throw new Error("Could not allocate a unique PIN after several attempts. Please try again.");
}

/** Used by the host (supabaseQuiz) and, via useQuizSessionRealtime, the player too (supabaseQuizPlayer). */
export async function getSession(sessionId: string, client: SupabaseClient = supabaseQuiz): Promise<QuizSession | null> {
  const { data, error } = await client.from("quiz_sessions").select("*").eq("id", sessionId).maybeSingle();

  if (error) {
    console.error("[quizSessionRepository] getSession:", error);
    throw new Error(error.message);
  }

  return data;
}

// ── Server-clock-authoritative session timing ───────────────────────────────
// question_started_at must never be stamped by a client's own Date.now() —
// the auto-advance safety net (quiz_participant_heartbeat) checks expiry
// against the DATABASE's clock, so a start-time written by a client with
// any clock drift makes a question look like it started earlier (or later)
// than it really did. These RPCs let the database set its own "now".

export async function startQuizSessionNow(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("start_quiz_session", { p_session_id: sessionId });
  if (error) {
    console.error("[quizSessionRepository] startQuizSessionNow:", error);
    throw new Error(error.message);
  }
}

/** `fromIndex` = the question the caller is showing. If the session has already moved past it (the safety net or a double click got there first) the server does nothing instead of skipping a question. */
export async function advanceQuizSessionNow(sessionId: string, fromIndex?: number): Promise<"question" | "ended"> {
  const { data, error } = await supabaseQuiz.rpc("advance_quiz_session", {
    p_session_id: sessionId,
    ...(fromIndex === undefined ? {} : { p_from_index: fromIndex }),
  });
  if (error) {
    console.error("[quizSessionRepository] advanceQuizSessionNow:", error);
    throw new Error(error.message);
  }
  return data as "question" | "ended";
}

/** The host's "start in N seconds" (0 / null clears it). Returns the database time the quiz will start at, or null. */
export async function setQuizStartTimer(sessionId: string, seconds: number | null): Promise<string | null> {
  const { data, error } = await supabaseQuiz.rpc("set_quiz_start_timer", { p_session_id: sessionId, p_seconds: seconds ?? 0 });
  if (error) {
    console.error("[quizSessionRepository] setQuizStartTimer:", error);
    throw new Error(error.message);
  }
  return (data as string | null) ?? null;
}

export async function pauseQuizSessionNow(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("pause_quiz_session", { p_session_id: sessionId });
  if (error) {
    console.error("[quizSessionRepository] pauseQuizSessionNow:", error);
    throw new Error(error.message);
  }
}

export async function resumeQuizSessionNow(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("resume_quiz_session", { p_session_id: sessionId });
  if (error) {
    console.error("[quizSessionRepository] resumeQuizSessionNow:", error);
    throw new Error(error.message);
  }
}

export async function endQuizSessionNow(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("end_quiz_session", { p_session_id: sessionId });
  if (error) {
    console.error("[quizSessionRepository] endQuizSessionNow:", error);
    throw new Error(error.message);
  }
}

export type { QuizSessionPhase };

export async function listSessionsForQuiz(quizId: string): Promise<QuizSession[]> {
  const { data, error } = await supabaseQuiz
    .from("quiz_sessions")
    .select("*")
    .eq("quiz_id", quizId)
    .eq("is_practice", false) // practice runs are never listed
    .is("open_link_id", null) // one-trainee attempts of an open link are shown on that link's page
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[quizSessionRepository] listSessionsForQuiz:", error);
    throw new Error(error.message);
  }

  return data ?? [];
}

export async function listSessionsForCompany(companyId: string): Promise<QuizSession[]> {
  const { data, error } = await supabaseQuiz
    .from("quiz_sessions")
    .select("*")
    .eq("company_id", companyId)
    .eq("is_practice", false) // practice runs are never listed
    .is("open_link_id", null) // one-trainee attempts of an open link are shown on that link's page
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[quizSessionRepository] listSessionsForCompany:", error);
    throw new Error(error.message);
  }

  return data ?? [];
}

/** The trainer left a practice run: it is ended if still going and deleted a few minutes later. */
export async function practiceLeave(kind: "quiz" | "exam", sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("practice_leave", { p_kind: kind, p_session_id: sessionId });
  if (error) {
    console.error("[quizSessionRepository] practiceLeave:", error);
    throw new Error(error.message);
  }
}

/** "Save result" switch of a running (or just finished) quiz / exam. OFF makes it a practice run: nothing is kept. */
export async function setSessionSaveResult(kind: "quiz" | "exam", sessionId: string, save: boolean): Promise<void> {
  const { error } = await supabaseQuiz.rpc("set_session_save_result", { p_kind: kind, p_session_id: sessionId, p_save: save });
  if (error) {
    console.error("[quizSessionRepository] setSessionSaveResult:", error);
    throw new Error(error.message);
  }
}

/** "Result on trainee screen" switch of a quiz / exam run. */
export async function setSessionShowResult(kind: "quiz" | "exam", sessionId: string, show: boolean): Promise<void> {
  const { error } = await supabaseQuiz.rpc("set_session_show_result", { p_kind: kind, p_session_id: sessionId, p_show: show });
  if (error) {
    console.error("[quizSessionRepository] setSessionShowResult:", error);
    throw new Error(error.message);
  }
}

/** Deletes practice runs that are due (left a while ago, or older than a day). Never throws: it is housekeeping. */
export async function purgePracticeSessions(): Promise<void> {
  try {
    await supabaseQuiz.rpc("purge_practice_sessions");
  } catch {
    /* housekeeping only */
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.from("quiz_sessions").delete().eq("id", sessionId);

  if (error) {
    console.error("[quizSessionRepository] deleteSession:", error);
    throw new Error(error.message);
  }
}

/** One statement for the whole batch, so clearing out a pile of old
 * practice sessions doesn't mean clicking delete once per row. */
export async function deleteSessions(sessionIds: string[]): Promise<void> {
  if (sessionIds.length === 0) return;
  const { error } = await supabaseQuiz.from("quiz_sessions").delete().in("id", sessionIds);

  if (error) {
    console.error("[quizSessionRepository] deleteSessions:", error);
    throw new Error(error.message);
  }
}

export async function deleteAllSessions(companyId: string): Promise<void> {
  const { error } = await supabaseQuiz.from("quiz_sessions").delete().eq("company_id", companyId);

  if (error) {
    console.error("[quizSessionRepository] deleteAllSessions:", error);
    throw new Error(error.message);
  }
}

export async function getSessionResults(sessionId: string): Promise<QuizSessionResultRow[]> {
  const { data, error } = await supabaseQuiz
    .from("quiz_session_results")
    .select("*")
    .eq("session_id", sessionId)
    .order("score", { ascending: false });

  if (error) {
    console.error("[quizSessionRepository] getSessionResults:", error);
    throw new Error(error.message);
  }

  return data ?? [];
}

/** The trainer releases or hides the answer paper of an ended Live Quiz (optionally for a number of minutes). */
export async function releaseQuizPaper(sessionId: string, release: boolean, minutes: number | null): Promise<void> {
  const { error } = await supabaseQuiz.rpc("release_quiz_paper", { p_session_id: sessionId, p_release: release, p_minutes: minutes });
  if (error) throw new Error(error.message);
}
