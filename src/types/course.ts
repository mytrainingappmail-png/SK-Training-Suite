/* =====================================================
   SK ENTERPRISE LMS
   COURSE TYPES
   ===================================================== */

// Course difficulty level — matches the level column in the courses table.
export type CourseLevel =
  | "beginner"
  | "intermediate"
  | "advanced";

/** Whatever is stored ("Intermediate", "Beginner to Intermediate", empty ...) -> one of the three levels the screens understand.
 *  A level that does not match a dropdown option made the dropdown LOOK like "Beginner" while the form held something else - so
 *  choosing Beginner did nothing and saving complained that no level was chosen. */
export function normalizeLevel(value: unknown): CourseLevel {
  const text = String(value ?? "").toLowerCase();
  const found = (["beginner", "intermediate", "advanced"] as CourseLevel[])
    .map((l) => ({ l, at: text.indexOf(l) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  return found ? found.l : "beginner";
}

// Matches every column in the courses table exactly.
export interface Course {

  id: string;

  company_id: string;

  category_id: string;

  course_code: string;

  course_name: string;

  short_description: string;

  full_description: string;

  // URL or storage path to the course thumbnail image.
  thumbnail: string;

  level: CourseLevel;

  duration_days: number;

  duration_hours: number;

  // Minimum score required to pass (0–100).
  passing_percentage: number;

  certificate_enabled: boolean;

  // Optional gate — when true, the course player disables "Next" until the
  // trainee marks the current lesson complete. "Back" is never gated by this.
  require_completion_before_next: boolean;

  // Optional gate — when true, a module whose lessons include a 'quiz'-type
  // lesson (that lesson's linked Assessment) must be passed before the
  // trainee can move on to the next module. Modules without a quiz lesson
  // are never gated by this, regardless of the setting.
  test_compulsory_after_module: boolean;

  // Platform-operator-only (frontend-gated) brand watermark, shown over
  // this course's WRITTEN/TEXT lesson content only (never video) to any
  // learner in any company, including one this course was cloned into —
  // see supabase/migrations/20260915110000_course_watermark.sql.
  watermark_enabled: boolean;

  watermark_text: string | null;

  watermark_orientation: 'horizontal' | 'vertical' | 'diagonal';

  watermark_opacity: number;

  // Same operator-only gate — disables right-click/selection/copy on this course's written
  // lesson content.
  no_copy: boolean;

  // Position among sibling courses in the same category — used for admin
  // drag-and-drop reordering, lower numbers appear first.
  display_order: number;

  active: boolean;

  // ID of the user who created the course.
  created_by: string;

  created_at: string;

  updated_at: string;

}

// Form type used for create and update operations.
// Omits server-generated fields.
export type CourseForm = Omit<
  Course,
  "id" | "created_at" | "updated_at"
>;

// Default values for initialising an empty CourseForm.
export const defaultCourseForm: CourseForm = {
  company_id: "",
  category_id: "",
  course_code: "",
  course_name: "",
  short_description: "",
  full_description: "",
  thumbnail: "",
  level: "beginner",
  duration_days: 0,
  duration_hours: 0,
  passing_percentage: 50,
  certificate_enabled: false,
  require_completion_before_next: false,
  test_compulsory_after_module: false,
  watermark_enabled: false,
  watermark_text: null,
  watermark_orientation: 'diagonal',
  watermark_opacity: 8,
  no_copy: false,
  display_order: 0,
  active: true,
  created_by: "",
};
