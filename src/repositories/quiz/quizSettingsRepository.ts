import { supabaseQuiz } from "../../lib/supabaseQuiz";
import { supabaseQuizPlayer } from "../../lib/supabaseQuizPlayer";
import type { QuizSettings, QuizPlayerSettings, QuizPublicBranding } from "../../types/quiz";
import { parseRankTitles, type RankTitle } from "../../utils/rankTitles";

const DEFAULT_SETTINGS: Omit<QuizSettings, "company_id" | "updated_at"> = {
  brand_name: null,
  brand_tagline: null,
  brand_logo_url: null,
  login_background_url: null,
  login_banner_url: null,
  favicon_url: null,
  footer_text: null,
  option_font_size: 16,
  option_colors: [
    { box: "#DC2626", font: "#FFFFFF" },
    { box: "#2563EB", font: "#FFFFFF" },
    { box: "#16A34A", font: "#FFFFFF" },
    { box: "#78350F", font: "#FFFFFF" },
  ],
  sound_enabled: true,
  default_join_mode: "open",
  champ_music: "builtin",
  champ_music_url: null,
  champ_music_volume: 70,
  topper_music: "off",
  topper_music_url: null,
  topper_music_volume: 80,
  result_pass_title: "🏆 Champion!",
  result_pass_message: "Outstanding performance — you've mastered this!",
  result_improve_title: "📈 Need Improvement",
  result_improve_message: "Good effort — review the material and try again!",
  result_fail_title: "💪 Keep Practicing",
  result_fail_message: "Don't worry — review the material and retake the quiz when ready.",
  cert_eligibility: "all_pass",
  login_motivational_words: null,
  login_words_enabled: true,
  login_logo_position: "top_center",
  login_logo_scale: 100,
  result_close_minutes: 5,
  exam_lobby_music: "builtin",
  exam_lobby_music_url: null,
  exam_lobby_music_volume: 60,
  quiz_lobby_music: "builtin",
  quiz_lobby_music_url: null,
  quiz_lobby_music_volume: 60,
  exam_reveal_answers: true,
  quiz_reveal_answers: true,
  quiz_allow_early_next: false,
  live_top_enabled: false,
  live_top_count: 5,
  live_top_show_me: true,
  live_top_name_style: "full",
  live_top_refresh_seconds: 5,
  paper_release_mode: "release",
  paper_default_minutes: null,
  paper_download: true,
  leaderboard_show_percent: true,
  live_top_show_percent: false,
  bg_kind: "none",
  bg_image_url: null,
  bg_opacity: 10,
  bg_layout: "center",
  bg_name_watermark: false,
  bg_name_opacity: 6,
  exam_hotspot_feedback_seconds: 3,
  exam_hotspot_feedback_size: "small",
};

/** Returns saved settings, or sensible defaults if this company has never saved any yet (no row exists until the first Save). */
export async function getSettings(companyId: string): Promise<QuizSettings> {
  const { data, error } = await supabaseQuiz.from("quiz_settings").select("*").eq("company_id", companyId).maybeSingle();

  if (error) {
    console.error("[quizSettingsRepository] getSettings:", error);
    throw new Error(error.message);
  }

  if (data) return data;
  // never saved anything yet: the top-rank wording starts from the suggested one kept in the database
  const titles = await getDefaultRankTitles().catch(() => [] as RankTitle[]);
  return { company_id: companyId, updated_at: new Date().toISOString(), ...DEFAULT_SETTINGS, rank_titles_enabled: titles.length > 0, rank_titles: titles };
}

/** The suggested wording for the top-rank titles (it lives in the database, not in the app). */
export async function getDefaultRankTitles(): Promise<RankTitle[]> {
  const { data, error } = await supabaseQuiz.rpc("default_rank_titles");
  if (error) throw new Error(error.message);
  return parseRankTitles(data);
}

export async function saveSettings(companyId: string, patch: Partial<QuizSettings>): Promise<QuizSettings> {
  const { data, error } = await supabaseQuiz
    .from("quiz_settings")
    .upsert({ company_id: companyId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "company_id" })
    .select()
    .single();

  if (error) {
    console.error("[quizSettingsRepository] saveSettings:", error);
    throw new Error(error.message);
  }

  return data;
}

/** Public, correctness-free subset for the player's own screen — looked up via the session they've joined. */
export async function getPlayerSettings(sessionId: string): Promise<QuizPlayerSettings> {
  const { data, error } = await supabaseQuizPlayer.rpc("get_quiz_player_settings", { p_session_id: sessionId });

  if (error) {
    console.error("[quizSettingsRepository] getPlayerSettings:", error);
    throw new Error(error.message);
  }

  const row = (data as QuizPlayerSettings[] | null)?.[0];
  return row ?? { ...DEFAULT_SETTINGS, brand_name: null, brand_logo_url: null, favicon_url: null, rank_titles_enabled: false, rank_titles: [] };
}

/** Whether this trainee may download their answer paper (admin's choice). If it cannot be asked, the answer is no. */
export async function getPaperDownloadAllowed(sessionId: string): Promise<boolean> {
  const { data, error } = await supabaseQuizPlayer.rpc("quiz_paper_download_allowed", { p_session_id: sessionId });
  return !error && data === true;
}

/** Pre-auth branding for the quiz admin login page — no company context exists yet (global unique usernames, no company code field), so this resolves to the first company with the module enabled, same fallback the main LMS login uses before a company code is typed. */
export async function getPublicQuizBranding(): Promise<QuizPublicBranding | null> {
  const { data, error } = await supabaseQuiz.rpc("get_quiz_public_branding");

  if (error) {
    console.error("[quizSettingsRepository] getPublicQuizBranding:", error);
    return null;
  }

  const row = (data as QuizPublicBranding[] | null)?.[0];
  return row ?? null;
}

export interface TopperMusic {
  url: string;
  volume: number;
}

/** The music for the topper's phone, or null when the trainer has it off (or this person did not take part). Only asked on a topper's result screen. */
export async function getMyTopperMusic(kind: "quiz" | "exam", sessionId: string): Promise<TopperMusic | null> {
  const { data, error } = await supabaseQuizPlayer.rpc("get_my_topper_music", { p_kind: kind, p_session_id: sessionId });
  if (error) return null;
  const row = ((data ?? []) as { music_url: string | null; volume: number | null }[])[0];
  return row?.music_url ? { url: row.music_url, volume: row.volume ?? 80 } : null;
}
