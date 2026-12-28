// Admin side of Exams - same supabaseQuiz identity as the rest of the Live
// Quiz admin surface. Every time value is stamped by the database.

import { supabaseQuiz } from "../../lib/supabaseQuiz";
import type {
  ExamSession, ExamSessionAdmin, ExamParticipantAdmin, ExamResultRow, ExamDetailRow, ExamQuestionStat, ExamLiveRow, ExamLiveQuestion,
} from "../../types/exam";

function fail(label: string, error: { message: string }): never {
  console.error(`[examAdminRepository] ${label}:`, error);
  throw new Error(error.message);
}

export interface ExamStartOptions {
  durationSeconds: number;
  startInSeconds?: number | null;
  startAt?: Date | null;
  /** A practice run: right / wrong shown, no shuffle, no certificate, nothing kept. */
  practice?: boolean;
}

export async function createExamSession(quizId: string, options: ExamStartOptions): Promise<ExamSession> {
  const { data, error } = await supabaseQuiz.rpc("create_exam_session", {
    p_quiz_id: quizId,
    p_duration_seconds: options.durationSeconds,
    p_start_in_seconds: options.startInSeconds ?? null,
    p_start_at: options.startAt ? options.startAt.toISOString() : null,
    p_practice: options.practice === true,
  });
  if (error) fail("createExamSession", error);
  const row = (data as ExamSession[] | null)?.[0];
  if (!row) throw new Error("Could not start the exam.");
  return row;
}

export async function startExamNow(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("start_exam_now", { p_session_id: sessionId });
  if (error) fail("startExamNow", error);
}

export async function extendExamSession(sessionId: string, addSeconds: number): Promise<void> {
  const { error } = await supabaseQuiz.rpc("extend_exam_session", { p_session_id: sessionId, p_add_seconds: addSeconds });
  if (error) fail("extendExamSession", error);
}

/** After the exam: give everyone full marks for a question ("full_marks", for a question that turned out wrong) or mark it again from the current answer key ("recompute"). Returns how many answers were touched. */
export async function regradeExamQuestion(sessionId: string, questionId: string, mode: "full_marks" | "recompute"): Promise<number> {
  const { data, error } = await supabaseQuiz.rpc("admin_regrade_question", { p_session_id: sessionId, p_question_id: questionId, p_mode: mode });
  if (error) fail("regradeExamQuestion", error);
  return Number(data ?? 0);
}

/** Fixes a mistyped participant name. */
export async function renameExamParticipant(participantId: string, name: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("rename_exam_participant", { p_participant_id: participantId, p_name: name });
  if (error) fail("renameExamParticipant", error);
}

/** Wipes one participant's answers so they can start over (only while the exam is running). */
export async function resetExamParticipant(participantId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("reset_exam_participant", { p_participant_id: participantId });
  if (error) fail("resetExamParticipant", error);
}

/** Undo an accidental Submit while the exam is still running. */
export async function reopenExamParticipant(participantId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("reopen_exam_participant", { p_participant_id: participantId });
  if (error) fail("reopenExamParticipant", error);
}

/** Running right / wrong / marks for every candidate while the exam is on. */
export async function getExamLiveAdmin(sessionId: string): Promise<ExamLiveRow[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_live_admin", { p_session_id: sessionId });
  if (error) fail("getExamLiveAdmin", error);
  return ((data as ExamLiveRow[] | null) ?? []).map((r) => ({ ...r, auto_marks: Number(r.auto_marks), possible_marks: Number(r.possible_marks) }));
}

export async function getExamLiveQuestions(sessionId: string): Promise<ExamLiveQuestion[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_live_questions", { p_session_id: sessionId });
  if (error) fail("getExamLiveQuestions", error);
  return (data as ExamLiveQuestion[] | null) ?? [];
}

/** Pauses ONE candidate (the clock keeps running for everyone). */
export async function stopExamParticipant(participantId: string, reason: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("stop_exam_participant", { p_participant_id: participantId, p_reason: reason });
  if (error) fail("stopExamParticipant", error);
}

export async function resumeExamParticipant(participantId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("resume_exam_participant", { p_participant_id: participantId });
  if (error) fail("resumeExamParticipant", error);
}

export async function endExamSession(sessionId: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("end_exam_session", { p_session_id: sessionId });
  if (error) fail("endExamSession", error);
}

export async function releaseExamResults(sessionId: string, release: boolean): Promise<void> {
  const { error } = await supabaseQuiz.rpc("release_exam_results", { p_session_id: sessionId, p_release: release });
  if (error) fail("releaseExamResults", error);
}

export async function getExamSessionAdmin(sessionId: string): Promise<ExamSessionAdmin> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_session_admin", { p_session_id: sessionId });
  if (error) fail("getExamSessionAdmin", error);
  const row = (data as ExamSessionAdmin[] | null)?.[0];
  if (!row) throw new Error("Exam not found.");
  return row;
}

export async function getExamParticipantsAdmin(sessionId: string): Promise<ExamParticipantAdmin[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_participants_admin", { p_session_id: sessionId });
  if (error) fail("getExamParticipantsAdmin", error);
  return (data as ExamParticipantAdmin[] | null) ?? [];
}

export async function getExamResults(sessionId: string): Promise<ExamResultRow[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_results", { p_session_id: sessionId });
  if (error) fail("getExamResults", error);
  return ((data as ExamResultRow[] | null) ?? []).map((r) => ({
    ...r,
    auto_marks: Number(r.auto_marks),
    manual_marks: Number(r.manual_marks),
    possible_marks: Number(r.possible_marks),
  }));
}

export async function getExamParticipantDetail(participantId: string): Promise<ExamDetailRow[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_participant_detail", { p_participant_id: participantId });
  if (error) fail("getExamParticipantDetail", error);
  return ((data as ExamDetailRow[] | null) ?? []).map((r) => ({
    ...r,
    marks_awarded: r.marks_awarded === null ? null : Number(r.marks_awarded),
    click_x: r.click_x === null ? null : Number(r.click_x),
    click_y: r.click_y === null ? null : Number(r.click_y),
    hotspot_taps: r.hotspot_taps ?? [],
  }));
}

export async function gradeExamAnswer(answerId: string, marks: number, comment: string): Promise<void> {
  const { error } = await supabaseQuiz.rpc("grade_exam_answer", { p_answer_id: answerId, p_marks: marks, p_comment: comment });
  if (error) fail("gradeExamAnswer", error);
}

export async function getExamQuestionStats(sessionId: string): Promise<ExamQuestionStat[]> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_question_stats", { p_session_id: sessionId });
  if (error) fail("getExamQuestionStats", error);
  return (data as ExamQuestionStat[] | null) ?? [];
}

export async function getExamSessionFolder(sessionId: string): Promise<string | null> {
  const { data, error } = await supabaseQuiz.rpc("get_exam_session_folder", { p_session_id: sessionId });
  if (error) fail("getExamSessionFolder", error);
  return (data as string | null) ?? null;
}

export async function moveExamSessionToFolder(sessionId: string, folderId: string | null): Promise<void> {
  const { error } = await supabaseQuiz.rpc("move_exam_session_to_folder", { p_session_id: sessionId, p_folder_id: folderId });
  if (error) fail("moveExamSessionToFolder", error);
}

/** Is this exam session a practice run / a one-trainee attempt of an open link? (read straight from the table: the admin view function does not carry them) */
export async function getExamSessionFlags(sessionId: string): Promise<{ practice: boolean; openLink: boolean; releaseWhenFinished: boolean }> {
  const { data } = await supabaseQuiz.from("exam_sessions").select("is_practice, open_link_id, release_when_finished").eq("id", sessionId).maybeSingle();
  return { practice: data?.is_practice === true, openLink: !!data?.open_link_id, releaseWhenFinished: data?.release_when_finished === true };
}

/** Is "Count each person's attempts" switched on for this exam? (A missing column / unreadable row simply means no.) */
export async function getQuizTrackAttempts(quizId: string): Promise<boolean> {
  const { data, error } = await supabaseQuiz.from("quizzes").select("track_attempts").eq("id", quizId).maybeSingle();
  if (error || !data) return false;
  return (data as { track_attempts?: boolean }).track_attempts === true;
}

/** Every finished, real (not practice) session of this exam, oldest first - the attempts of one person are counted across them. */
export async function listFinishedExamSessionsForAttempts(quizId: string): Promise<{ id: string; opens_at: string; finished_at: string }[]> {
  const { data, error } = await supabaseQuiz
    .from("exam_sessions")
    .select("id, opens_at, finished_at")
    .eq("quiz_id", quizId)
    .eq("is_practice", false)
    .not("finished_at", "is", null)
    .order("opens_at", { ascending: true })
    .limit(100);
  if (error) fail("listFinishedExamSessionsForAttempts", error);
  return (data ?? []) as { id: string; opens_at: string; finished_at: string }[];
}

export async function listExamSessions(quizId: string): Promise<ExamSession[]> {
  const { data, error } = await supabaseQuiz
    .from("exam_sessions")
    .select("*")
    .eq("quiz_id", quizId)
    .eq("is_practice", false) // practice runs are never listed
    .is("open_link_id", null) // one-trainee attempts of an open link are shown on that link's page
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) fail("listExamSessions", error);
  return data ?? [];
}

/** Photos are in a private bucket - the admin views them through short-lived signed links. */
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabaseQuiz.storage.from("exam-answers").createSignedUrls(paths, 3600);
  if (error) fail("signedPhotoUrls", error);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}
