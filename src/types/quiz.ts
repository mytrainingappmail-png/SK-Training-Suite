import type { RankTitle } from "../utils/rankTitles";
// Live Quiz module — Phase 1 types.
// Deliberately separate from src/types/app.ts (User/Employee) — quiz admins
// and quiz participants are not LMS employees.

export type QuizAdminRole = "super_admin" | "admin";
export type QuizAdminStatus = "active" | "disabled";
/** Only meaningful for role "admin" — a super_admin always has full edit rights regardless of this value. "admin" + view_only sees everything, changes nothing; "admin" + edit has full content/session control but can't manage other users. */
export type QuizPermissionLevel = "view_only" | "edit";

export interface QuizAdmin {
  id: string;
  company_id: string;
  auth_user_id: string | null;
  username: string;
  display_name: string;
  role: QuizAdminRole;
  permission_level: QuizPermissionLevel;
  status: QuizAdminStatus;
  contact_email: string | null;
  contact_mobile: string | null;
  created_at: string;
}

export interface QuizCategory {
  id: string;
  company_id: string;
  name: string;
  display_order: number;
}

/** One of the trainer's own locations (Settings → Locations). Quizzes, exams and the sessions run from them can carry one. */
export interface QuizLocation {
  id: string;
  company_id: string;
  name: string;
  active: boolean;
  display_order: number;
}

/** "Open test link": trainees start the quiz / exam themselves with a link (no PIN), each with their own timer. One per quiz / exam. */
export interface QuizOpenLink {
  id: string;
  company_id: string;
  quiz_id: string;
  token: string;
  enabled: boolean;
  opens_at: string | null;
  closes_at: string | null;
  /** How many attempts one name may make (null = unlimited). */
  max_attempts: number | null;
  /** Exams only: show the trainee the result right after they submit, or only once the trainer releases it. */
  release_results: "immediate" | "manual";
  created_at: string;
}

/** What the link page shows the trainee (get_open_test_info). */
export interface OpenTestInfo {
  title: string | null;
  mode: "live" | "exam" | null;
  description: string | null;
  question_count: number;
  duration_minutes: number | null;
  pass_pct: number;
  status: "open" | "not_yet" | "closed" | "unavailable";
  company_name: string | null;
  max_attempts: number | null;
}

export interface OpenTestStart {
  kind: "exam" | "quiz";
  session_id: string;
  participant_id: string;
  quiz_title: string;
}

/** One trainee's attempt on an open link (get_open_test_attempts). */
export interface OpenTestAttempt {
  kind: "exam" | "quiz";
  session_id: string;
  participant_id: string;
  display_name: string;
  started_at: string;
  finished_at: string | null;
  status: "in_progress" | "finished" | "time_up" | "not_submitted";
  marks_obtained: number | null;
  total_marks: number | null;
  percent: number | null;
  result: "PASS" | "FAIL" | "NEED_IMPROVEMENT" | null;
  pending_written: number;
  tab_switches: number;
}

export type QuizDifficulty = "Easy" | "Medium" | "Hard";
export type QuizStatus = "draft" | "published";

export interface Quiz {
  id: string;
  company_id: string;
  created_by: string | null;
  title: string;
  /** Short code of the test, e.g. V001 - unique in the company, editable. */
  code: string;
  description: string;
  category_id: string | null;
  difficulty: QuizDifficulty;
  default_timer_seconds: number;
  passing_score_pct: number;
  improve_threshold_pct: number;
  shuffle_options: boolean;
  shuffle_questions: boolean;
  /** Anti-cheat — independent of shuffle_questions. Each participant gets their OWN deterministic order of the same question set (like shuffle_options already does per-participant), so looking at a neighbor's screen shows a different question at the same "Q3 of 10". When on, there's no longer one "current question" for the whole session, so the host/TV screen can't show its content — see QuizHostLivePage. */
  shuffle_questions_per_participant: boolean;
  /** Random subset per trainee: each person gets this many of the questions (their own random set). null / absent = all of them. Only used while shuffle_questions_per_participant is on. */
  pick_count?: number | null;
  /** Count each person's attempts on this test (same name across its sessions) and show on which attempt they passed. Off = not counted (e.g. a test repeated on the floor). */
  track_attempts?: boolean;
  /** Off for practice/ungraded quizzes — no certificate is offered regardless of score. */
  issue_certificate: boolean;
  /** "live" = the Live Quiz (one question at a time, everyone together); "exam" = a paper-style test (see the Exams tab). */
  mode: "live" | "exam";
  /** Exams only — the default length of the whole paper, pre-filled when the exam is started. */
  exam_duration_minutes: number | null;
  /** Does a trainee learn "right / wrong" the moment they answer? null = follow the company default (Quiz Settings / Exams). */
  reveal_answers?: boolean | null;
  /** Live Quiz only: may a player press Next as soon as they have answered? null = follow the company default (off). */
  allow_early_next?: boolean | null;
  /** Live Quiz: show the top ranks on each trainee's screen while the quiz runs. null = follow the company default (off). */
  live_top_enabled?: boolean | null;
  /** Answer paper after a Live Quiz: null = follow the company default (Quiz Settings). */
  paper_release_mode?: PaperMode | null;
  /** May trainees download their answer paper as a PDF: null = follow the company default (Quiz Settings). */
  paper_download?: boolean | null;
  /** Who gets a certificate for THIS quiz / exam: null = follow the company default (Quiz Settings). */
  cert_eligibility?: CertEligibility | null;
  /** Certificate only from this percentage (null = from the pass mark). A number below the pass mark has no effect. */
  cert_min_pct?: number | null;
  /** Background behind the questions on the trainee's screen: null = follow the company default, 'none', 'logo' or 'image' (bg_image_url). */
  bg_kind?: QuizBackgroundKind | null;
  bg_image_url?: string | null;
  /** Where this quiz / exam is for (null = no location). New sessions take it at launch. */
  location_id?: string | null;
  status: QuizStatus;
  created_at: string;
  updated_at: string;
}

/** One correct area on a hotspot image, all in 0-100 "percent of the image" space. A tap inside ANY zone of a question is correct. `color` is optional (admin-chosen, hex) — unset zones fall back to the default green so older questions render unchanged. `label` is an admin-only note (e.g. "Pataudi Road") to tell overlapping areas apart while marking — never rendered on a candidate-facing screen, since that would give the answer away. */
export type HotspotZone =
  | { shape: "circle"; x: number; y: number; r: number; color?: string; label?: string }
  | { shape: "rect"; x: number; y: number; w: number; h: number; color?: string; label?: string }
  | { shape: "poly"; points: [number, number][]; color?: string; label?: string };

export type QuizQuestionType = "mcq" | "truefalse" | "hotspot" | "written";

export interface QuizQuestionOption {
  id: string;
  question_id: string;
  option_text: string;
  /** Hindi version (Devanagari with common English words), optional. */
  option_text_hi?: string | null;
  is_correct: boolean;
  display_order: number;
}

export interface QuizQuestion {
  id: string;
  quiz_id: string;
  question_text: string;
  /** Hindi version (Devanagari with common English words), optional. */
  question_text_hi?: string | null;
  type: QuizQuestionType;
  timer_seconds: number | null;
  marks: number;
  explanation: string;
  explanation_hi?: string | null;
  /** The same question in several tests shares this id (it survives re-saving a test). Editing one can update them all. */
  origin_uid?: string;
  /** What this question is about (e.g. "RERA", "Payment plan") - used by the topic report on the Results screens. */
  topic?: string | null;
  /** The test this question was first written in. */
  home_quiz_id?: string | null;
  display_order: number;
  /** Skipped entirely when the quiz is launched live, and excluded from every total-question/percentage/pass-fail calculation — reversible, unlike deleting the question. */
  is_hidden: boolean;
  /** The source quiz's title when this question arrived via mergeQuizzes — lets a merged quiz's questions later be found and removed by which project they came from. Null for a question created directly. */
  source_label: string | null;
  /** The specific original question this one was copied from via mergeQuizzes — lets it be re-synced later if the original changes. Null for a question created directly, or if the original was since deleted. */
  source_question_id: string | null;
  options: QuizQuestionOption[];
  /** Only meaningful when type is "hotspot" — the image the trainee taps on, and the one correct spot on it (target_x/target_y/target_radius, all 0-100 as a percent of the image's width/height). */
  image_url: string | null;
  target_x: number | null;
  target_y: number | null;
  target_radius: number | null;
  /** All correct areas (any shape, any number). Null/empty on older questions, which fall back to the single target_x/y/radius circle above. */
  hotspot_zones: HotspotZone[] | null;
}

/** A quiz with its questions/options — the shape the builder edits as one unit. */
export interface QuizWithQuestions extends Quiz {
  questions: QuizQuestion[];
}

export interface QuizRosterEntry {
  id: string;
  company_id: string;
  employee_code: string;
  name: string;
  phone: string;
  active: boolean;
}

export type QuizSessionPhase = "lobby" | "question" | "paused" | "ended";
export type QuizJoinMode = "open" | "strict";

export interface QuizSession {
  id: string;
  /** "Result on trainee screen" switched off for this run. */
  hide_trainee_result?: boolean;
  quiz_id: string;
  company_id: string;
  host_admin_id: string | null;
  pin: string;
  phase: QuizSessionPhase;
  current_question_index: number;
  join_mode: QuizJoinMode;
  question_order: string[] | null;
  started_at: string | null;
  ended_at: string | null;
  /** Frozen at launch from the quiz's own choice or the company default: does a player learn right / wrong the moment they answer? */
  reveal_answers?: boolean;
  /** Frozen at launch: may a player press Next as soon as they have answered (their own question, own timer)? */
  allow_early_next?: boolean;
  /** A practice run: plays like the real thing but nothing is kept, no certificate, never listed in results. */
  is_practice?: boolean;
  /** Set when this session is a one-trainee attempt of an open link (no ranking there). */
  open_link_id?: string | null;
  /** Lobby wait music frozen at launch (null = none was set: no music). */
  lobby_music?: ChampMusic | null;
  lobby_music_url?: string | null;
  lobby_music_volume?: number | null;
  /** Frozen at launch: "release" (the trainer releases the answer paper), "auto" (shown right after the quiz) or "off". Older sessions: null = auto. */
  paper_mode?: PaperMode | null;
  paper_released?: boolean;
  paper_released_at?: string | null;
  /** Minutes the released paper stays open (null = until hidden). */
  paper_minutes?: number | null;
  /** When the host's start countdown ends (database time); null = the host starts it by hand. */
  scheduled_start_at?: string | null;
  /** The location its quiz had when it was launched. */
  location_id?: string | null;
  /** When the current question actually started, server time — the clock every device's countdown (and the auto-advance safety net) anchors to, instead of each device timing its own fresh countdown from whenever it happened to load the question. */
  question_started_at: string | null;
  created_at: string;
  /** Set once this session has been moved into a Batch Records folder — see QuizResultFolder. */
  folder_id: string | null;
}

export interface QuizParticipant {
  id: string;
  session_id: string;
  auth_user_id: string;
  display_name: string;
  score: number;
  correct_count: number;
  /** Marks of the questions answered correctly (null = unknown: an older result whose answers were not kept). */
  marks_earned?: number | null;
  total_response_time_ms: number;
  tab_switch_count: number;
  joined_at: string;
  /** Updated by that participant's own periodic heartbeat — lets the host see who's actually still connected. */
  last_seen_at: string | null;
  /** Set while the host has paused this player (their answers are refused until resumed). */
  stopped_at?: string | null;
  stop_reason?: string | null;
  /** Set when this player pressed Next to get ahead of the host's question (the question number they are on). */
  my_index?: number | null;
  /** This player's own random questions ("N of M each"); null = the whole quiz. */
  question_ids?: string[] | null;
}

/** get_quiz_live_admin — one player's running numbers for the host. */
export interface QuizLiveRow {
  participant_id: string;
  answered_count: number;
  correct_count: number;
  wrong_count: number;
  stopped_at: string | null;
  stop_reason: string | null;
  /** Marks earned so far, and the marks of the questions answered so far (the leaderboard percentage). */
  marks_got?: number;
  marks_answered?: number;
}

export interface QuizAnswer {
  id: string;
  session_id: string;
  participant_id: string;
  question_id: string;
  selected_option_id: string | null;
  /** Only set for a "hotspot" question's answer — where the participant tapped, as a percent (0-100) of the image's width/height. */
  click_x: number | null;
  click_y: number | null;
  is_correct: boolean;
  response_time_ms: number;
  answered_at: string;
}

export type QuizGrade = "PASS" | "NEED_IMPROVEMENT" | "FAIL";

export interface QuizSessionResultRow {
  session_id: string;
  quiz_id: string;
  company_id: string;
  quiz_title: string;
  passing_score_pct: number;
  improve_threshold_pct: number;
  started_at: string | null;
  ended_at: string | null;
  total_questions: number;
  participant_id: string;
  display_name: string;
  score: number;
  correct_count: number;
  total_response_time_ms: number;
  rank: number;
  percent_correct: number;
  grade: QuizGrade;
  /** Set once this session has been moved into a Batch Records folder — see QuizResultFolder. */
  folder_id: string | null;
  /** The location of the session (see QuizSession.location_id). */
  location_id?: string | null;
  /** Marks earned (null = unknown: an older result whose answers were not kept — then percent_correct is by question count as before). */
  marks_obtained?: number | null;
  /** Total marks of the quiz. */
  total_marks?: number;
  /** Set when the session is a one-trainee attempt of an open link (no ranking there). */
  open_link_id?: string | null;
}

/** A named, permanent archive for ended sessions (typically final tests) —
 * "Batch Records" in the Results page. Company-wide, not tied to one quiz,
 * since a batch's record may span more than one quiz/module. */
export interface QuizResultFolder {
  id: string;
  company_id: string;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Who certificates go to for a quiz, admin-configured — a competition, not a participation trophy. */
export type CertEligibility = "all_pass" | "top1" | "top2" | "top3";

/** What happens to the trainee's answer paper after a Live Quiz: the trainer releases it / it shows by itself / it is never shown. */
export type PaperMode = "release" | "auto" | "off";

/** Public, correctness-free payload returned by get_current_quiz_question RPC. */
export interface PublicQuizQuestionOption {
  option_id: string;
  option_text: string;
  option_order: number;
}

export interface PublicQuizQuestion {
  question_id: string;
  question_text: string;
  type: QuizQuestionType;
  timer_seconds: number;
  question_index: number;
  total_questions: number;
  options: PublicQuizQuestionOption[];
  /** Only set for a "hotspot" question — never its target_x/y/radius, which stay server-side until scoring. */
  image_url: string | null;
}

export interface SubmitAnswerResult {
  /** null when the trainer has chosen not to reveal right / wrong while answering. */
  is_correct: boolean | null;
  correct_option_id: string | null;
  points_awarded: number;
  explanation: string | null;
}

/** Returned by submit_quiz_hotspot_answer — reveals the correct spot only after the tap has already been scored. */
export interface SubmitHotspotAnswerResult {
  is_correct: boolean | null;
  target_x: number | null;
  target_y: number | null;
  target_radius: number | null;
  points_awarded: number;
  explanation: string | null;
  hotspot_zones: HotspotZone[] | null;
}

export interface OptionColor {
  box: string;
  font: string;
}

export type CertTemplate = "classic_gold" | "royal_blue" | "modern_purple" | "minimal_white" | "dark_elegant" | "premium_embossed" | "royal_seal";
export type ChampMusic = "builtin" | "custom" | "off";
/** Where the small, crisp logo mark sits — independent of the watermark toggle below, so a design can have both at once. */
export type CertLogoPosition = "top_center" | "top_left" | "top_right";
/** "both" draws the existing two-slot side-by-side layout unchanged; "single" draws only Signatory 1, positioned by cert_signature_align. */
export type CertSignatureMode = "both" | "single";
/** Only applies when cert_signature_mode is "single". */
export type CertSignatureAlign = "left" | "center" | "right";
/** Same "Picture watermark or Text watermark" choice Word's own watermark dialog offers — "none" draws neither. */
export type CertWatermarkType = "none" | "logo" | "text";
/** Purely cosmetic crop shape for the candidate photo slot — applies whether or not a photo has actually been attached yet. */
export type CertPhotoFrame = "circle" | "square" | "rounded_square" | "hexagon" | "oval" | "polaroid";
/** An optional award badge drawn above the signature line, independent of which base template is chosen — "seal" is a wax-seal medallion, "medal" is a gold medal with ribbon tails. */
export type CertAwardSeal = "none" | "medal" | "seal";

export interface QuizSettings {
  company_id: string;
  brand_name: string | null;
  brand_tagline: string | null;
  brand_logo_url: string | null;
  login_background_url: string | null;
  login_banner_url: string | null;
  favicon_url: string | null;
  footer_text: string | null;
  option_font_size: number;
  option_colors: OptionColor[];
  sound_enabled: boolean;
  default_join_mode: QuizJoinMode;
  champ_music: ChampMusic;
  champ_music_url: string | null;
  champ_music_volume: number;
  /** Music played only on the TOPPER's own phone when the result shows (rank 1, passed): "off" or "custom" (the trainer's upload). */
  topper_music?: "off" | "custom";
  topper_music_url?: string | null;
  topper_music_volume?: number;
  result_pass_title: string | null;
  result_pass_message: string | null;
  result_improve_title: string | null;
  result_improve_message: string | null;
  result_fail_title: string | null;
  result_fail_message: string | null;
  cert_eligibility: CertEligibility;
  /** The three best passing results get their own title (see utils/rankTitles). Missing = the suggested wording, switched on. */
  rank_titles_enabled?: boolean;
  rank_titles?: RankTitle[] | null;
  /** One word/quote per line — the falling text on the trainee login/join landing screen. Falls back to a built-in default list when blank. */
  login_motivational_words: string | null;
  /** Turns the falling-words effect on the landing screen on/off entirely — independent of the word list itself. */
  login_words_enabled: boolean;
  /** Where the brand logo sits on the trainee landing screen — top_center is inline above the heading, top_left/top_right pin it to a corner. */
  login_logo_position: CertLogoPosition;
  /** Percent scale of the landing-screen logo's base size (64px). */
  login_logo_scale: number;
  /** How long the post-quiz result screen stays open before auto-closing back to Join Quiz. */
  result_close_minutes: number;
  /** Plays while a candidate waits in the Exam lobby before opens_at — same builtin/custom/off shape as champ_music, independent choice. */
  exam_lobby_music: ChampMusic;
  exam_lobby_music_url: string | null;
  exam_lobby_music_volume: number;
  /** Wait music for live-quiz lobbies (copied into each session at launch). */
  quiz_lobby_music?: ChampMusic;
  quiz_lobby_music_url?: string | null;
  quiz_lobby_music_volume?: number;
  /** Instant right/wrong feedback during an exam (never the running score/marks) — mcq/truefalse color the chosen option, hotspot colors each confirmed tap. */
  exam_reveal_answers: boolean;
  /** Company default for Live Quizzes: tell a player right / wrong the moment they answer. A quiz can override it in its own settings. */
  quiz_reveal_answers: boolean;
  /** Company default for Live Quizzes: let players press Next as soon as they have answered. A quiz can override it. */
  quiz_allow_early_next: boolean;
  /** Live Quiz: the top ranks (names and place only, never points) on the trainee's own screen while the quiz runs. Company default; one quiz may differ. */
  live_top_enabled: boolean;
  /** How many names the board shows (3-10). */
  live_top_count: number;
  /** A trainee who is outside the top list still sees their own place. */
  live_top_show_me: boolean;
  /** "full" = the whole name, "first" = first name only. */
  live_top_name_style: LiveTopNameStyle;
  /** How often a trainee's board refreshes, in seconds (3-30). */
  live_top_refresh_seconds: number;
  /** Company default for the answer paper after a Live Quiz. */
  paper_release_mode: PaperMode;
  /** Minutes the paper stays open after the trainer releases it (null = until the trainer hides it). */
  paper_default_minutes: number | null;
  /** Trainees may download their answer paper (PDF) after a Live Quiz. */
  paper_download: boolean;
  /** The host's leaderboard shows each player's running percentage (by marks: earned / marks of the questions answered so far). */
  leaderboard_show_percent: boolean;
  /** The trainee's own top-ranks board also shows that percentage (off to begin with). */
  live_top_show_percent: boolean;
  /** Company default for the background behind the questions on the trainee's screen (a quiz / exam can differ). */
  bg_kind: QuizBackgroundKind;
  bg_image_url: string | null;
  /** How strong the background is, in percent - limited to a range that keeps the text readable (see QUIZ_BG_OPACITY_MIN/MAX). */
  bg_opacity: number;
  bg_layout: QuizBackgroundLayout;
  /** The trainee's own name, faint and tiled over the screen (deters screenshots being shared). */
  bg_name_watermark: boolean;
  bg_name_opacity: number;
  /** How long a hotspot tap's name/"wrong spot" label stays on screen before fading. 0 = stays until the next tap. */
  exam_hotspot_feedback_seconds: number;
  exam_hotspot_feedback_size: HotspotFeedbackSize;
  updated_at: string;
}

export type HotspotFeedbackSize = "small" | "medium" | "large";

export type LiveTopNameStyle = "full" | "first";

/** The live board's setup for one session, worked out by the database (quiz's own choice, else company default; off while right/wrong is hidden). */
export interface LiveTopConfig {
  enabled: boolean;
  count: number;
  show_me: boolean;
  name_style: LiveTopNameStyle;
  refresh_seconds: number;
  show_percent?: boolean;
}

/** One line of the live board: place and name (and, when the company switched it on, the running percentage). */
export interface LiveTopRow {
  rank: number;
  display_name: string;
  is_me: boolean;
  percent?: number | null;
}

/** Limits the database enforces; the settings screen uses the same. */
export const LIVE_TOP_COUNT_MIN = 3;
export const LIVE_TOP_COUNT_MAX = 10;
export const LIVE_TOP_REFRESH_MIN = 3;
export const LIVE_TOP_REFRESH_MAX = 30;

export type QuizBackgroundKind = "none" | "logo" | "image";
export type QuizBackgroundLayout = "center" | "tile" | "corner" | "fill";

/** What a trainee's screen shows behind the questions, already worked out by the database (quiz's own choice, else the company default). */
export interface QuizBackground {
  kind: QuizBackgroundKind;
  url: string | null;
  opacity: number;
  layout: QuizBackgroundLayout;
  name_watermark: boolean;
  name_opacity: number;
}

/** Limits the database enforces; the settings screen uses the same so the text always stays readable. */
export const QUIZ_BG_OPACITY_MIN = 3;
export const QUIZ_BG_OPACITY_MAX = 25;
export const QUIZ_BG_NAME_OPACITY_MIN = 2;
export const QUIZ_BG_NAME_OPACITY_MAX = 15;

/** One saved certificate design. A company can keep several (e.g. a
 * "gold seal" version and a plain one) and switch which is_active one
 * actually gets used at issuance without losing the others. */
export interface CertTemplateDraft {
  id: string;
  company_id: string;
  name: string;
  is_active: boolean;
  template: CertTemplate;
  company_name: string | null;
  company_name_align: CertSignatureAlign;
  logo_url: string | null;
  logo_position: CertLogoPosition;
  logo_scale: number;
  /** Independent of logo_position — an optional full-page background watermark, either an image faded out or custom diagonal text (Word-style), on top of (not instead of) the small positioned logo mark. */
  watermark_type: CertWatermarkType;
  /** Only used when watermark_type is "text". */
  watermark_text: string | null;
  /** Only used when watermark_type is "logo" — a separate image just for the watermark, distinct from logo_url (the small corner mark). Falls back to logo_url when not set, so existing templates keep working unchanged. */
  watermark_image_url: string | null;
  title: string;
  achievement_line: string;
  signatory1_name: string | null;
  signatory1_title: string | null;
  signatory1_image_url: string | null;
  signatory1_scale: number;
  signatory1_name_scale: number;
  signatory2_name: string | null;
  signatory2_title: string | null;
  signatory2_image_url: string | null;
  signatory2_scale: number;
  signatory2_name_scale: number;
  signature_mode: CertSignatureMode;
  signature_align: CertSignatureAlign;
  /** Reserves a spot on the layout for the candidate's photo — the image itself is attached per-certificate by an admin after issuance, never self-uploaded. */
  photo_enabled: boolean;
  /** Crop shape for that photo slot — cosmetic only. */
  photo_frame: CertPhotoFrame;
  /** An optional award badge above the signature line — independent of the template's own built-in decorations. */
  award_seal: CertAwardSeal;
  created_at: string;
  updated_at: string;
}

export type CertTemplateDraftForm = Omit<CertTemplateDraft, "id" | "company_id" | "is_active" | "created_at" | "updated_at">;

/** Correctness-free subset a participant's browser can see, via get_quiz_player_settings RPC. */
export interface QuizPlayerSettings {
  option_font_size: number;
  option_colors: OptionColor[];
  sound_enabled: boolean;
  brand_name: string | null;
  brand_logo_url: string | null;
  favicon_url: string | null;
  result_pass_title: string | null;
  result_pass_message: string | null;
  result_improve_title: string | null;
  result_improve_message: string | null;
  result_fail_title: string | null;
  result_fail_message: string | null;
  cert_eligibility: CertEligibility;
  result_close_minutes: number;
  rank_titles_enabled?: boolean;
  rank_titles?: RankTitle[] | null;
  /** The background behind the questions (null = none). */
  bg?: QuizBackground | null;
  /** The live top-ranks board (off when absent). */
  live_top?: LiveTopConfig | null;
}

/** The calling participant's own outcome, via get_my_result RPC. */
export interface MyQuizResult {
  correct_count: number;
  total_questions: number;
  percent_correct: number;
  grade: QuizGrade;
  marks_obtained?: number | null;
  total_marks?: number;
}

/** Pre-auth branding for the quiz admin login page, via get_quiz_public_branding RPC. */
export interface QuizPublicBranding {
  company_name: string | null;
  brand_name: string | null;
  brand_tagline: string | null;
  brand_logo_url: string | null;
  login_background_url: string | null;
  login_banner_url: string | null;
  favicon_url: string | null;
  footer_text: string | null;
  login_motivational_words: string | null;
  login_words_enabled: boolean;
  login_logo_position: CertLogoPosition;
  login_logo_scale: number;
  exam_lobby_music: ChampMusic;
  exam_lobby_music_url: string | null;
  exam_lobby_music_volume: number;
  exam_reveal_answers: boolean;
  exam_hotspot_feedback_seconds: number;
  exam_hotspot_feedback_size: HotspotFeedbackSize;
  /** Exam screens only: the background behind the questions (null = none). */
  bg?: QuizBackground | null;
}

export interface QuizCertificate {
  id: string;
  cert_number: string;
  candidate_name: string;
  quiz_title: string;
  score_line: string;
  template: CertTemplate;
  issued_at: string;
  company_name: string;
  company_name_align: CertSignatureAlign;
  cert_logo_url: string | null;
  cert_logo_position: CertLogoPosition;
  cert_logo_scale: number;
  cert_watermark_type: CertWatermarkType;
  cert_watermark_text: string | null;
  cert_watermark_image_url: string | null;
  cert_title: string;
  achievement_line: string;
  signatory1_name: string | null;
  signatory1_title: string | null;
  signatory1_image_url: string | null;
  signatory1_scale: number;
  signatory1_name_scale: number;
  signatory2_name: string | null;
  signatory2_title: string | null;
  signatory2_image_url: string | null;
  signatory2_scale: number;
  signatory2_name_scale: number;
  signature_mode: CertSignatureMode;
  signature_align: CertSignatureAlign;
  photo_enabled: boolean;
  cert_photo_frame: CertPhotoFrame;
  cert_award_seal: CertAwardSeal;
  candidate_photo_url: string | null;
}

export interface AnswerDistributionOption {
  option_id: string;
  option_text: string;
  is_correct: boolean;
  count: number;
}

export interface AnswerDistributionQuestion {
  question_id: string;
  question_text: string;
  display_order: number;
  options: AnswerDistributionOption[];
  totalAnswered: number;
}

export interface DashboardFilters {
  fromIso?: string;
  toIso?: string;
  categoryId?: string | null;
  quizId?: string | null;
  trainerId?: string | null;
  employeeName?: string | null;
  /** The location switch at the top: only that location's sessions and quizzes. null = all locations. */
  locationId?: string | null;
}

export interface DashboardTrendPoint {
  label: string;
  value: number;
}

export interface DashboardKpis {
  totalQuizzes: number;
  publishedQuizzes: number;
  draftQuizzes: number;
  liveSessionsNow: number;
  completedSessions: number;
  todaysParticipants: number;
  totalParticipants: number;
  questionBankSize: number;
  averageScorePct: number;
  passPct: number;
  failPct: number;
  improvePct: number;
  completionPct: number;
  avgResponseTimeMs: number;
  certificatesGenerated: number;
}

export interface DashboardFilterOptions {
  categories: { id: string; name: string }[];
  quizzes: { id: string; title: string }[];
  trainers: { id: string; name: string }[];
  employees: string[];
}

export interface QuizPerformanceRow {
  quizId: string;
  title: string;
  categoryName: string | null;
  difficulty: QuizDifficulty;
  status: QuizStatus;
  sessionsCount: number;
  participantsCount: number;
  averageScorePct: number;
  passPct: number;
}

export interface DashboardRecentQuiz {
  id: string;
  title: string;
  status: QuizStatus;
  updatedAt: string;
}

export interface DashboardRecentSession {
  id: string;
  quizTitle: string;
  phase: QuizSessionPhase;
  participantCount: number;
  createdAt: string;
}

export interface DashboardRecentResult {
  sessionId: string;
  participantId: string;
  quizTitle: string;
  displayName: string;
  percent: number;
  grade: QuizGrade;
  endedAt: string;
}

export interface DashboardRecentCertificate {
  id: string;
  candidateName: string;
  quizTitle: string;
  issuedAt: string;
}

export interface DashboardSnapshot {
  kpis: DashboardKpis;
  participationTrend: DashboardTrendPoint[];
  scoreTrend: DashboardTrendPoint[];
  certificateTrend: DashboardTrendPoint[];
  passFail: { label: string; value: number; color: string }[];
  categoryPerformance: DashboardTrendPoint[];
  difficultyPerformance: DashboardTrendPoint[];
  trainerPerformance: DashboardTrendPoint[];
  topQuizzes: DashboardTrendPoint[];
  bottomQuizzes: DashboardTrendPoint[];
  topParticipants: DashboardTrendPoint[];
  quizPerformanceTable: QuizPerformanceRow[];
  recentQuizActivity: DashboardRecentQuiz[];
  recentSessions: DashboardRecentSession[];
  recentResults: DashboardRecentResult[];
  recentCertificates: DashboardRecentCertificate[];
}

export interface ChampionRow {
  participant_id: string;
  display_name: string;
  best_percent: number;
  sessions_played: number;
}

/** One row per option (mcq/truefalse) or one row total (hotspot), returned by get_my_answer_review — group client-side by question_index. */
export interface AnswerReviewOptionRow {
  question_index: number;
  question_text: string;
  explanation: string;
  type: QuizQuestionType;
  option_id: string | null;
  option_text: string | null;
  is_correct: boolean | null;
  was_chosen: boolean | null;
  image_url: string | null;
  target_x: number | null;
  target_y: number | null;
  target_radius: number | null;
  click_x: number | null;
  click_y: number | null;
  hotspot_is_correct: boolean | null;
  hotspot_zones: HotspotZone[] | null;
}

export interface AnswerReviewQuestion {
  question_index: number;
  question_text: string;
  explanation: string;
  type: QuizQuestionType;
  options: { option_id: string; option_text: string; is_correct: boolean; was_chosen: boolean }[];
  /** Only set when type is "hotspot". */
  hotspot: {
    image_url: string | null;
    target_x: number | null;
    target_y: number | null;
    target_radius: number | null;
    click_x: number | null;
    click_y: number | null;
    is_correct: boolean | null;
    hotspot_zones: HotspotZone[] | null;
  } | null;
}

/** A Final Result record: a frozen copy of one ended session's results, stored on its own so deleting the original
 * session (or the quiz) never touches it. */
export interface QuizFinalResult {
  id: string;
  company_id: string;
  folder_id: string;
  /** The session this was copied from — may no longer exist. */
  source_session_id: string | null;
  quiz_id: string | null;
  quiz_title: string;
  started_at: string | null;
  ended_at: string | null;
  passing_score_pct: number | null;
  improve_threshold_pct: number | null;
  rows: QuizSessionResultRow[];
  distribution: AnswerDistributionQuestion[];
  saved_at: string;
}

/** One candidate's line in a round brought in from an Excel file (as mapped by the trainer at upload time). */
export interface FinalUploadRow {
  name: string;
  score: number | null;
  total: number | null;
  percent: number | null;
  correct: number | null;
  wrong: number | null;
  remarks: string;
}

/** A round uploaded from Excel into a Final Result folder (see migration 20261014100000). */
export interface QuizFinalUpload {
  id: string;
  company_id: string;
  folder_id: string;
  round_label: string;
  file_name: string;
  pass_pct: number | null;
  round_date: string | null;
  rows: FinalUploadRow[];
  created_at: string;
}

/** The trainer's feedback for one candidate of a Final Result folder. */
export interface QuizFinalFeedback {
  id: string;
  company_id: string;
  folder_id: string;
  candidate_key: string;
  display_name: string;
  feedback: string;
  updated_at: string;
}
