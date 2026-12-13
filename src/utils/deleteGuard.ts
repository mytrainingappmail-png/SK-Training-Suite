// The platform owner gets a second, final warning before content is deleted - asked in one place, just before the request
// goes to the server, so no screen can skip it. Other companies are never asked.

import { supabase } from '../lib/supabase';
import { isPlatformOwner } from '../services/platformTexts/platformTextService';

const GUARDED = new Set([
  'courses', 'modules', 'lessons', 'assessments', 'question_bank', 'learning_paths', 'induction_days', 'induction_day_sections',
  'real_estate_projects', 'real_estate_project_sections', 'real_estate_project_categories', 'real_estate_project_brochures',
  'scripts', 'help_articles', 'brainstorming_items', 'email_templates', 'market_data_entries', 'video_subjects', 'library_videos',
  'employee_of_the_month', 'course_categories', 'quizzes', 'quiz_sessions', 'exam_sessions', 'surveys',
]);
/** One "yes" covers the other requests of the same delete. */
const ONE_DELETE_MS = 4000;

let owner = false;
let approvedUntil = 0;

export function needsSecondWarning(url: string, method: string): boolean {
  if (method.toUpperCase() !== 'DELETE') return false;
  const table = url.match(/\/rest\/v1\/([^/?]+)/)?.[1];
  return !!table && GUARDED.has(table);
}

/** True when the delete may go to the server. `saving` = the last button pressed was Save: replacing old rows is not a delete. */
export function allowDelete(url: string, method: string, saving: boolean): boolean {
  if (!owner || saving || !needsSecondWarning(url, method) || Date.now() < approvedUntil) return true;
  if (!window.confirm('FINAL WARNING\n\nDelete this? It moves to the Recycle Bin and can be restored for 30 days.')) return false;
  approvedUntil = Date.now() + ONE_DELETE_MS;
  return true;
}

/** Call once when the app starts. */
export function watchOwnerForDeleteGuard() {
  const check = () => { void isPlatformOwner().then((o) => { owner = o; }); };
  check();
  supabase.auth.onAuthStateChange(() => { setTimeout(check, 0); });
}
