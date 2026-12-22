// src/services/coursePlayer/coursePlayerService.ts
// Business logic only — no Supabase imports.

import {
  getCoursePlayerData,
  getCoursePreviewData,
  markLessonComplete,
  getPassedAssessmentIds,
  getTakeableAssessmentIds,
} from '../../repositories/coursePlayer/coursePlayerRepository';

import type { CoursePlayerData } from '../../types/coursePlayer';

export async function loadCoursePlayer(
  enrollmentId: string,
  employeeId:   string,
): Promise<CoursePlayerData> {
  if (!enrollmentId) throw new Error('Enrollment ID is required.');
  if (!employeeId)   throw new Error('Employee ID is required.');
  return await getCoursePlayerData(enrollmentId, employeeId);
}

export async function completeLesson(
  enrollmentId:    string,
  lessonId:        string,
  companyId:       string,
  totalLessons:    number,
  completedCount:  number,
): Promise<number> {
  if (!enrollmentId) throw new Error('Enrollment ID is required.');
  if (!lessonId)     throw new Error('Lesson ID is required.');

  const next       = Math.min(completedCount + 1, totalLessons);
  const percentage = totalLessons > 0 ? Math.round((next / totalLessons) * 100) : 0;

  await markLessonComplete(enrollmentId, lessonId, companyId, percentage);
  return percentage;
}

export async function loadPassedAssessmentIds(
  employeeId:    string,
  assessmentIds: string[],
): Promise<Set<string>> {
  if (!employeeId || assessmentIds.length === 0) return new Set();
  return await getPassedAssessmentIds(employeeId, assessmentIds);
}

export async function loadTakeableAssessmentIds(assessmentIds: string[]): Promise<Set<string>> {
  return await getTakeableAssessmentIds(assessmentIds);
}

/** The course as an employee sees it, for the owner / admin to look at (nothing is saved). */
export async function loadCoursePlayerPreview(courseId: string): Promise<CoursePlayerData> {
  if (!courseId) throw new Error('Course ID is required.');
  return await getCoursePreviewData(courseId);
}
