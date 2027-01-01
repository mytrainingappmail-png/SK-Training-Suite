// src/modules/courses/SimpleCourses.tsx
//
// "My Courses" — making a course in one place:
//   1. New course → type a name (nothing else is asked; code, level, category are filled in).
//   2. Add chapters, and inside them videos, reading pages and files.
//   3. Choose who can see it, press Publish.
// It works on the same data as the older Course screens, so nothing is duplicated or migrated.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import SectionHeroBanner from '../../components/learning/SectionHeroBanner';
import RichTextEditor from '../../components/shared/RichTextEditor';
import { useAuthorization } from '../../hooks/useAuthorization';
import { getMyCompanyId } from '../../services/company/currentCompanyContext';
import { loadCompany } from '../../services/company/companyService';
import { loadTemplates } from '../../services/certificateTemplate/certificateTemplateService';
import FinalTestCard from './FinalTestCard';
import CoursePlayerPreview from './CoursePlayerPreview';
import LessonExtras from './LessonExtras';
import ChapterBoxControl from './ChapterBoxControl';
import CourseTestRules from './CourseTestRules';
import CourseLockSwitch from './CourseLockSwitch';
import { chapterBoxStyle, useChapterBox } from './chapterBox';
import SectionPartsEditor from '../../components/shared/SectionPartsEditor';
import { addPart, cleanParts, partsText, readParts, readingHtmls } from '../../types/sectionParts';
import { autoMinutes, wordsPerMinute } from '../../utils/readingTime';
import { loadPlatformText } from '../../services/platformTexts/platformTextService';
import type { SectionPart } from '../../types/sectionParts';
import { htmlToText } from '../../utils/htmlToText';
import { protectionPatchFromCompany } from '../../components/shared/ContentWatermark';
import { uploadDocument, uploadImage, uploadVideo } from '../../services/contentEditor/contentEditorService';
import { fitCardImage } from '../../utils/fitCardImage';
import DayModuleLinksBar from '../../components/shared/DayModuleLinksBar';
import CopyDayModuleModal from '../../components/shared/CopyDayModuleModal';
import { LockedNotice, OwnerLockSwitch, useLockedRoots } from '../../components/shared/OwnerLock';
import DraftSafety from '../../components/shared/DraftSafety';
import { recordSaved } from '../../services/contentSafety/contentSafetyService';
import * as repo from '../../repositories/simpleCourse/simpleCourseRepository';
import type { AssignableEmployee, CourseAssignment, CourseProtection, SimpleCourse, SimpleLesson, SimpleLessonType, SimpleModule } from '../../repositories/simpleCourse/simpleCourseRepository';

const INPUT = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400';
const BTN = 'rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50';

/** Lessons with typed-in changes that are not saved yet - asked about before anything closes them. */
const dirtyLessons = new Map<string, () => boolean>();
function confirmLeave(): boolean {
  if (![...dirtyLessons.values()].some((isDirty) => isDirty())) return true;
  return confirm('You have changes in a lesson that are not saved yet. Leave WITHOUT saving them?');
}

function usageNote(u: { learners: number; results: number }, what: string): string {
  if (u.learners === 0 && u.results === 0) return '';
  const parts: string[] = [];
  if (u.learners > 0) parts.push(`${u.learners} employee${u.learners === 1 ? ' has' : 's have'} already worked on ${what}`);
  if (u.results > 0) parts.push(`${u.results} test result${u.results === 1 ? '' : 's'} exist${u.results === 1 ? 's' : ''}`);
  return `${parts.join(' and ')}. Deleting it removes that progress. `;
}

const TYPE_LABEL: Record<string, string> = { video: 'Video', text: 'Reading', document: 'File' };
const TYPE_ICON: Record<string, string> = { video: '🎬', text: '📄', document: '📎' };

function resourceTypeFor(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'pdf';
  if (['ppt', 'pptx'].includes(ext)) return 'ppt';
  if (['doc', 'docx'].includes(ext)) return 'word';
  if (['xls', 'xlsx'].includes(ext)) return 'excel';
  if (ext === 'zip') return 'zip';
  return 'other';
}

// ─────────────────────────────────────────────────────────────────────────────

export default function SimpleCourses() {
  const { can, PERMISSIONS } = useAuthorization();
  const canCreate = can(PERMISSIONS.CREATE_COURSE);
  const canEdit = can(PERMISSIONS.EDIT_COURSE);
  const canDelete = can(PERMISSIONS.DELETE_COURSE);

  const [companyId, setCompanyId] = useState<string | null>(null);
  const [courses, setCourses] = useState<SimpleCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const { isLocked } = useLockedRoots();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const cid = await getMyCompanyId();
      setCompanyId(cid);
      setCourses(cid ? await repo.listCourses(cid) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createNew() {
    if (!companyId) return;
    if (!newName.trim()) { setError('Give the course a name first.'); return; }
    setBusy(true);
    setError('');
    try {
      // A new course starts with the company's own content-protection defaults (same as the older Course screen).
      const company = await loadCompany().catch(() => null);
      const id = await repo.createCourse(companyId, newName, newDesc, company ? protectionPatchFromCompany(company) : {});
      setCreating(false);
      setNewName('');
      setNewDesc('');
      await load();
      setOpenId(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the course.');
    } finally {
      setBusy(false);
    }
  }

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? courses.filter((c) => c.course_name.toLowerCase().includes(q)) : courses;
  }, [courses, search]);

  if (openId) {
    return <CourseEditor courseId={openId} companyId={companyId} canEdit={canEdit} canDelete={canDelete} onBack={() => { setOpenId(null); void load(); }} />;
  }

  return (
    <div className="space-y-6">
      <SectionHeroBanner
        eyebrow="Courses"
        title="My Courses"
        subtitle="Create a course, add your videos and reading, publish, then give it to your team."
        statLabel="Courses"
        statValue={courses.length}
      />

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search courses…" className={`${INPUT} max-w-xs`} />
        {canCreate && !creating && (
          <button type="button" onClick={() => setCreating(true)} className={`${BTN} ml-auto bg-slate-900 text-white hover:bg-slate-700`}>
            + New course
          </button>
        )}
      </div>

      {creating && (
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-sm font-bold text-slate-800">What is the course called?</h3>
          <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Sales Basics" className={`${INPUT} mt-3`}
            onKeyDown={(e) => { if (e.key === 'Enter') void createNew(); }} />
          <textarea value={newDesc} onChange={(e) => setNewDesc(e.target.value)} rows={2} placeholder="One line about it (optional)" className={`${INPUT} mt-2`} />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void createNew()} disabled={busy} className={`${BTN} bg-slate-900 text-white hover:bg-slate-700`}>
              {busy ? 'Creating…' : 'Create and start adding content'}
            </button>
            <button type="button" onClick={() => { setCreating(false); setError(''); }} className={`${BTN} border border-slate-200 text-slate-700 hover:bg-slate-50`}>Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
          <p className="text-base font-semibold text-slate-800">{courses.length === 0 ? 'No courses yet' : 'No course matches your search'}</p>
          {courses.length === 0 && canCreate && <p className="mt-1 text-sm text-slate-500">Press “+ New course” — you only need a name to begin.</p>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <div key={c.id} className="flex flex-col rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-400">
            <button type="button" onClick={() => setOpenId(c.id)} className="flex-1 rounded-t-2xl p-5 pb-3 text-left">
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-bold text-slate-900">{c.course_name}</p>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {c.active ? 'Published' : 'Draft'}
                </span>
              </div>
              {c.short_description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{c.short_description}</p>}
              <p className="mt-3 text-xs text-slate-500">{c.chapters} chapter{c.chapters === 1 ? '' : 's'} · {c.lessons} lesson{c.lessons === 1 ? '' : 's'}</p>
            </button>
            <div className="px-3 pb-3">
              <CourseLockSwitch
                courseId={c.id} courseName={c.course_name} on={!!c.test_compulsory_after_module} ownerLocked={isLocked('course', c.id)}
                onChanged={(on) => setCourses((list) => list.map((x) => (x.id === c.id ? { ...x, test_compulsory_after_module: on } : x)))}
              />
            </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

/** The course content editor on its own (chapters, lessons, reading pages with parts, FAQ, tests, pictures, who the course is for).
 *  Used from the Courses screen so a course is edited right where it is listed - the Course Builder is not needed. Who may edit is
 *  not fixed in the code: it follows the roles (Roles & Permissions -> Edit / Create / Delete Course), which the admin gives or takes. */
export function CourseContentEditor({ courseId, onBack }: { courseId: string; onBack: () => void }) {
  const { can, PERMISSIONS } = useAuthorization();
  const [companyId, setCompanyId] = useState<string | null>(null);
  useEffect(() => { getMyCompanyId().then(setCompanyId).catch(() => setCompanyId(null)); }, []);
  const canEdit = can(PERMISSIONS.EDIT_COURSE);
  return (
    <div className="space-y-4">
      {!canEdit && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          👁 View only — your role does not include “Edit Course”. Your admin can give it in Roles &amp; Permissions.
        </p>
      )}
      <CourseEditor courseId={courseId} companyId={companyId} canEdit={canEdit} canDelete={can(PERMISSIONS.DELETE_COURSE)} onBack={onBack} />
    </div>
  );
}

function CourseEditor({ courseId, companyId, canEdit: roleCanEdit, canDelete: roleCanDelete, onBack }: {
  courseId: string; companyId: string | null; canEdit: boolean; canDelete: boolean; onBack: () => void;
}) {
  // A course the platform owner sent and locked can be hidden and given to people, but not changed or deleted.
  const { isLocked } = useLockedRoots();
  const locked = isLocked('course', courseId);
  const canEdit = roleCanEdit && !locked;
  // dark box around each chapter (platform owner sets its border)
  const chapterBox = useChapterBox();
  // only one lesson open for editing in the whole course at a time
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const canDelete = roleCanDelete && !locked;
  const canHide = roleCanEdit;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(false);
  const [courseCompany, setCourseCompany] = useState<string | null>(null);
  const [outline, setOutline] = useState<SimpleModule[]>([]);
  const [people, setPeople] = useState<AssignableEmployee[]>([]);
  const [assignments, setAssignments] = useState<CourseAssignment[]>([]);
  const [search, setSearch] = useState('');
  // Brand watermark / copy-block: only the platform owner's own account sees these controls.
  const [isOwner, setIsOwner] = useState(false);
  const [certificateReady, setCertificateReady] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewModuleId, setPreviewModuleId] = useState<string | null>(null);
  const [protection, setProtection] = useState<CourseProtection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(''), 2200); };
  const guard = async (fn: () => Promise<void>, ok?: string) => {
    setError('');
    try { await fn(); if (ok) flash(ok); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); }
  };

  const refreshOutline = useCallback(async () => { setOutline(await repo.getOutline(courseId)); }, [courseId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [course, mods, emps, assigned] = await Promise.all([
          repo.getCourse(courseId), repo.getOutline(courseId),
          companyId ? repo.listEmployees(companyId) : Promise.resolve([] as AssignableEmployee[]),
          repo.getAssignments(courseId),
        ]);
        if (cancelled) return;
        setName(course.course_name);
        setDescription(course.short_description ?? '');
        setActive(course.active);
        setCourseCompany(course.company_id);
        setProtection({
          watermark_enabled: course.watermark_enabled, watermark_text: course.watermark_text,
          watermark_orientation: course.watermark_orientation, watermark_opacity: course.watermark_opacity, no_copy: course.no_copy,
        });
        loadCompany().then((c) => { if (!cancelled) setIsOwner(c?.is_platform_operator ?? false); }).catch(() => undefined);
        loadTemplates().then((t) => { if (!cancelled) setCertificateReady(t.length > 0); }).catch(() => undefined);
        setOutline(mods);
        setPeople(emps);
        setAssignments(assigned);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not open this course.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [courseId, companyId]);

  const lessonCount = outline.reduce((n, m) => n + m.lessons.length, 0);

  async function togglePublish() {
    if (!active && lessonCount === 0) { setError('Add at least one lesson before publishing.'); return; }
    setBusy(true);
    await guard(async () => {
      await repo.updateCourse(courseId, { active: !active });
      setActive(!active);
    }, !active ? 'Published — now give it to the people who should take it.' : 'Unpublished — employees no longer see it.');
    setBusy(false);
  }

  function changeProtection(patch: Partial<CourseProtection>, saveNow = true) {
    if (!protection) return;
    setProtection({ ...protection, ...patch });
    if (saveNow) void guard(() => repo.updateCourse(courseId, patch), 'Saved');
  }

  async function assign(list: AssignableEmployee[]) {
    if (!companyId || list.length === 0) return;
    await guard(async () => {
      const added = await repo.assignEmployees(companyId, courseId, list);
      setAssignments(await repo.getAssignments(courseId));
      flash(added === 0 ? 'They already have this course.' : `Given to ${added} employee${added === 1 ? '' : 's'}.`);
    });
  }

  async function takeAway(employeeId: string) {
    await guard(async () => {
      await repo.unassignEmployee(courseId, employeeId);
      setAssignments(await repo.getAssignments(courseId));
    }, 'Removed');
  }

  async function copyCourse() {
    if (!confirmLeave()) return;
    if (!confirm('Make a copy of this whole course? The copy starts as a Draft and nobody is assigned to it.')) return;
    setBusy(true);
    await guard(async () => { await repo.duplicateCourse(courseId); flash('Course copied as a Draft — it is in your courses list.'); onBack(); });
    setBusy(false);
  }

  async function removeCourse() {
    const enrolled = await repo.enrolledCount(courseId);
    const warn = enrolled > 0
      ? `${enrolled} employee(s) are enrolled in this course. Deleting it ALSO deletes their progress. Delete anyway?`
      : 'Delete this course and everything in it? This cannot be undone.';
    if (!confirm(warn)) return;
    await guard(async () => { await repo.deleteCourse(courseId); onBack(); });
  }

  async function moveChapter(index: number, dir: -1 | 1) {
    const other = outline[index + dir];
    const me = outline[index];
    if (!other) return;
    await guard(async () => {
      await Promise.all([repo.updateModule(me.id, { module_order: index + dir + 1 }), repo.updateModule(other.id, { module_order: index + 1 })]);
      await refreshOutline();
    });
  }

  if (loading) return <p className="text-sm text-slate-500">Loading…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => { if (confirmLeave()) onBack(); }} className="text-sm font-semibold text-slate-600 hover:text-slate-900">← All courses</button>
        {canEdit && (
          <button type="button" disabled={busy} onClick={() => void copyCourse()} title="Make a copy of this course (chapters, lessons, tests). The copy starts as a Draft with nobody assigned." className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">⧉ Duplicate course</button>
        )}
        <button type="button" onClick={() => setPreviewOpen(true)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100">👁 Preview as employee</button>
        {isOwner && courseCompany && courseCompany === companyId && <OwnerLockSwitch kind="course" id={courseId} />}
      </div>
      {previewOpen && <CoursePlayerPreview courseId={courseId} onClose={() => setPreviewOpen(false)} />}
      {previewModuleId && <CoursePlayerPreview courseId={courseId} moduleId={previewModuleId} onClose={() => setPreviewModuleId(null)} />}

      {locked && <LockedNotice what="course" kind="course" id={courseId} title={name} />}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-700">{notice}</p>}

      {/* Name + publish */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-[240px] flex-1 space-y-2">
            <input
              value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)}
              onBlur={() => { if (name.trim()) void guard(() => repo.updateCourse(courseId, { course_name: name.trim() }), 'Saved'); }}
              className={`${INPUT} text-lg font-bold`} placeholder="Course name"
            />
            <textarea
              value={description} disabled={!canEdit} rows={2} onChange={(e) => setDescription(e.target.value)}
              onBlur={() => void guard(() => repo.updateCourse(courseId, { short_description: description.trim() }), 'Saved')}
              className={INPUT} placeholder="A line about this course (optional)"
            />
          </div>
          <div className="text-right">
            <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
              {active ? 'Published' : 'Draft — not visible to employees'}
            </span>
            {canHide && (
              <button type="button" onClick={() => void togglePublish()} disabled={busy}
                className={`${BTN} mt-3 block w-full ${active ? 'border border-slate-300 text-slate-700 hover:bg-slate-50' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}>
                {locked ? (active ? 'Hide from employees' : 'Show to employees') : active ? 'Unpublish' : 'Publish'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Protect the content — owner only. Shown on reading pages (never on video); travels with every copy you send to a customer. */}
      {isOwner && protection && (
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox" className="mt-1" disabled={!canEdit} checked={protection.watermark_enabled}
              onChange={(e) => changeProtection({ watermark_enabled: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-bold text-slate-800">Protect this course with my watermark</span>
              <span className="block text-xs text-slate-500">Your name across every reading page. It stays on the copies customers receive, and they cannot remove it.</span>
            </span>
          </label>
          {protection.watermark_enabled && (
            <div className="mt-4 space-y-3 pl-7">
              <input
                value={protection.watermark_text ?? ''} disabled={!canEdit} className={INPUT} placeholder="Watermark text, e.g. your brand name"
                onChange={(e) => changeProtection({ watermark_text: e.target.value }, false)}
                onBlur={() => changeProtection({ watermark_text: (protection.watermark_text ?? '').trim() })}
              />
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex gap-1">
                  {(['horizontal', 'diagonal', 'vertical'] as const).map((o) => (
                    <button
                      key={o} type="button" disabled={!canEdit} onClick={() => changeProtection({ watermark_orientation: o })}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${protection.watermark_orientation === o ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >{o}</button>
                  ))}
                </div>
                <div className="flex flex-1 items-center gap-2 text-xs text-slate-500">
                  Light
                  <input
                    type="range" min={3} max={40} className="flex-1" disabled={!canEdit} value={protection.watermark_opacity}
                    onChange={(e) => changeProtection({ watermark_opacity: Number(e.target.value) }, false)}
                    onMouseUp={() => changeProtection({ watermark_opacity: protection.watermark_opacity })}
                    onTouchEnd={() => changeProtection({ watermark_opacity: protection.watermark_opacity })}
                    onKeyUp={() => changeProtection({ watermark_opacity: protection.watermark_opacity })}
                  />
                  Dark
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" disabled={!canEdit} checked={protection.no_copy} onChange={(e) => changeProtection({ no_copy: e.target.checked })} />
                Do not allow copying or right-click on reading pages
              </label>
            </div>
          )}
        </div>
      )}

      {/* Who takes it */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Who should take this course?</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {assignments.length === 0
                ? 'Nobody yet — employees see the course only after you give it to them.'
                : `${assignments.length} of ${people.length} employees have this course.`}
            </p>
          </div>
          {roleCanEdit && people.length > 0 && (
            <button type="button" onClick={() => void assign(people)} className={`${BTN} bg-slate-900 text-white hover:bg-slate-700`}>
              Give to everyone
            </button>
          )}
        </div>
        {people.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No employees found. Add employees first.</p>
        ) : (
          <>
            <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${INPUT} mt-3`} placeholder="Or find a person to give it to…" />
            <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
              {people
                .filter((p) => `${p.first_name} ${p.last_name ?? ''} ${p.employee_code}`.toLowerCase().includes(search.trim().toLowerCase()))
                .map((p) => {
                  const a = assignments.find((x) => x.employee_id === p.id);
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                      <span>{p.first_name} {p.last_name ?? ''} <span className="text-xs text-slate-400">· {p.employee_code}</span></span>
                      {a ? (
                        <span className="flex items-center gap-3 text-xs">
                          <span className="font-semibold text-emerald-700">✓ Has this course</span>
                          {roleCanEdit && a.status === 'PENDING' && (
                            <button type="button" onClick={() => void takeAway(p.id)} className="text-red-600 hover:underline">Remove</button>
                          )}
                        </span>
                      ) : roleCanEdit ? (
                        <button type="button" onClick={() => void assign([p])} className="text-xs font-semibold text-slate-700 hover:underline">Give course</button>
                      ) : null}
                    </div>
                  );
                })}
            </div>
          </>
        )}
      </div>

      {/* One place for the rules of every chapter test */}
      <CourseTestRules
        courseId={courseId} canEdit={canEdit} refreshKey={outline}
        beforeApply={() => { if (!confirmLeave()) return false; setOpenLessonId(null); return true; }}
        onApplied={refreshOutline}
      />

      {/* Chapters - each in a dark box; border thickness and colour are set by the platform owner */}
      <div className="space-y-5">
        {chapterBox.owner && <ChapterBoxControl key={`${chapterBox.box.width}-${chapterBox.box.color}`} box={chapterBox.box} onSave={chapterBox.save} />}
        {outline.map((m, mi) => (
          <div key={m.id} className="rounded-3xl bg-slate-900 p-2 shadow-lg" style={chapterBoxStyle(chapterBox.box)}>
          <ChapterCard
            key={m.id} module={m} index={mi} total={outline.length} canEdit={canEdit} canHide={canHide}
            onMove={(dir) => void moveChapter(mi, dir)}
            onRename={(n) => guard(() => repo.updateModule(m.id, { module_name: n.trim() || m.module_name }), 'Saved')}
            onDuplicate={() => guard(async () => { await repo.duplicateModule(m.id); await refreshOutline(); }, 'Chapter copied — it is at the end of the course')}
            onDelete={async () => {
              const u = await repo.usageOfModule(m.id);
              if (!confirm(`${usageNote(u, 'this chapter')}Delete the chapter “${m.module_name}” and its ${m.lessons.length} lesson(s)? This cannot be undone.`)) return;
              await guard(async () => { await repo.deleteModule(m.id); await refreshOutline(); });
            }}
            guard={guard} refresh={refreshOutline}
            onPreview={() => setPreviewModuleId(m.id)}
            openLesson={openLessonId} setOpenLesson={setOpenLessonId}
          />
          </div>
        ))}
        {canEdit && (
          <button type="button" onClick={() => void guard(async () => { await repo.addModule(courseId, `Chapter ${outline.length + 1}`, outline.length + 1); await refreshOutline(); })}
            className={`${BTN} w-full border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50`}>
            + Add chapter
          </button>
        )}
      </div>

      <FinalTestCard courseId={courseId} courseName={name} companyId={companyId} canEdit={canEdit} hasChapter={outline.length > 0} certificateReady={certificateReady} />

      {canDelete && (
        <div className="pt-4 text-right">
          <button type="button" onClick={() => void removeCourse()} className="text-xs font-semibold text-red-600 hover:underline">Delete this course</button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

/** One small picture picker (upload / replace / remove) used for a chapter's or a lesson's card picture. */
function CardPicture({ label, url, onChange, guard }: { label: string; url: string | null; onChange: (url: string) => Promise<void>; guard: (fn: () => Promise<void>, ok?: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    await guard(async () => { await onChange((await uploadImage(await fitCardImage(f))).url); }, 'Picture saved');
    setBusy(false);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {url ? <img src={url} alt="" className="h-14 w-24 rounded-lg object-cover ring-1 ring-slate-200" /> : <div className="flex h-14 w-24 items-center justify-center rounded-lg bg-slate-100 text-[11px] text-slate-400 ring-1 ring-slate-200">No picture</div>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <label className={`${BTN} cursor-pointer border border-slate-300 bg-white py-1.5 text-xs text-slate-700 hover:bg-slate-50 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {busy ? 'Uploading…' : url ? 'Replace' : 'Upload'}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {url && <button type="button" disabled={busy} onClick={() => void guard(async () => { await onChange(''); }, 'Picture removed')} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>}
      </div>
    </div>
  );
}

function ChapterCard({ module: m, index, total, canEdit, canHide, onMove, onRename, onDelete, onDuplicate, onPreview, guard, refresh, openLesson, setOpenLesson }: {
  module: SimpleModule; index: number; total: number; canEdit: boolean; canHide: boolean; onPreview: () => void; onDuplicate: () => Promise<void>;
  /** The one lesson open for editing in the whole course (opening another closes it, after asking if it has unsaved changes). */
  openLesson: string | null; setOpenLesson: (id: string | null) => void;
  onMove: (dir: -1 | 1) => void; onRename: (name: string) => Promise<void>; onDelete: () => Promise<void>;
  guard: (fn: () => Promise<void>, ok?: string) => Promise<void>; refresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState(m.module_name);
  const [desc, setDesc] = useState(m.description ?? '');
  useEffect(() => { setDesc(m.description ?? ''); }, [m.description]);
  const [startWith, setStartWith] = useState<{ lessonId: string; kind: 'faq' | 'test' | 'parts' } | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const [copiedTick, setCopiedTick] = useState(0);

  useEffect(() => { setTitle(m.module_name); }, [m.module_name]);

  async function add(type: SimpleLessonType, title = '', start?: 'faq' | 'test' | 'parts') {
    if (openLesson && !confirmLeave()) return; // the new lesson opens, so the one open now closes
    await guard(async () => {
      const id = await repo.addLesson(m.id, type, title, m.lessons.length + 1);
      await refresh();
      setStartWith(start ? { lessonId: id, kind: start } : null);
      setOpenLesson(id);
    });
  }

  async function moveLesson(i: number, dir: -1 | 1) {
    const me = m.lessons[i];
    const other = m.lessons[i + dir];
    if (!other) return;
    await guard(async () => {
      await Promise.all([repo.updateLesson(me.id, { display_order: i + dir + 1 }), repo.updateLesson(other.id, { display_order: i + 1 })]);
      await refresh();
    });
  }

  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Chapter {index + 1}</span>
        <input value={title} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (title !== m.module_name) void onRename(title); }}
          className="min-w-[180px] flex-1 rounded-lg border border-transparent px-2 py-1 text-base font-semibold text-slate-900 hover:border-slate-200 focus:border-slate-300 focus:outline-none" />
        <button type="button" onClick={onPreview} title="See this chapter the way an employee sees it" className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">👁 Preview chapter</button>
        {canEdit && (
          <button type="button" onClick={() => void onDuplicate()} title="Make a copy of this chapter with all its lessons and tests" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">⧉ Duplicate</button>
        )}
        {canEdit && (
          <button type="button" onClick={() => setCopyOpen(true)} title="Make a Day of the Induction from this chapter" className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">📋 Copy to Induction</button>
        )}
        {canEdit && (
          <div className="flex items-center gap-1 text-slate-500">
            <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" title="Move up">↑</button>
            <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" title="Move down">↓</button>
            <button type="button" onClick={() => void onDelete()} className="rounded px-2 py-1 text-red-500 hover:bg-red-50" title="Delete chapter">🗑</button>
          </div>
        )}
      </div>

      <div className="space-y-2 border-b border-slate-100 px-5 py-3">
        <DayModuleLinksBar kind="module" id={m.id} refreshKey={`${copiedTick}|${syncNote}|${m.module_name}|${m.lessons.length}`} onToast={setSyncNote} onSynced={() => void refresh()} />
        {syncNote && <p className="text-xs text-emerald-700">{syncNote}</p>}
        {canEdit ? (
          <>
            <CardPicture label="Chapter picture" url={m.thumbnail || null} guard={guard} onChange={async (url) => { await repo.updateModule(m.id, { thumbnail: url }); await refresh(); }} />
            <textarea value={desc} rows={2} onChange={(e) => setDesc(e.target.value)}
              onBlur={() => { if (desc.trim() !== (m.description ?? '').trim()) void guard(async () => { await repo.updateModule(m.id, { description: desc.trim() }); await refresh(); }, 'Saved'); }}
              className={INPUT} placeholder="A line about this chapter (optional) - employees see it on the chapter card" />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={m.active !== false} onChange={() => void guard(async () => { await repo.updateModule(m.id, { active: m.active === false }); await refresh(); }, m.active === false ? 'Chapter is visible to employees' : 'Chapter hidden from employees')} />
              Visible to employees <span className="text-xs text-slate-500">(untick to hide the whole chapter without deleting it)</span>
            </label>
          </>
        ) : canHide ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={m.active !== false} onChange={() => void guard(async () => { await repo.updateModule(m.id, { active: m.active === false }); await refresh(); }, m.active === false ? 'Chapter is visible to employees' : 'Chapter hidden from employees')} />
            Visible to employees <span className="text-xs text-slate-500">(untick to hide the whole chapter)</span>
          </label>
        ) : null}
      </div>

      <div className="divide-y divide-slate-100">
        {m.lessons.length === 0 && <p className="px-5 py-4 text-sm text-slate-500">No lessons yet — add a video, a reading page or a file below.</p>}
        {m.lessons.map((l, li) => (
          <LessonRow
            key={l.id} lesson={l} index={li} total={m.lessons.length} canEdit={canEdit}
            startWith={startWith?.lessonId === l.id ? startWith.kind : undefined}
            courseId={m.course_id}
            open={openLesson === l.id} onToggle={() => { if (openLesson && !confirmLeave()) return; setOpenLesson(openLesson === l.id ? null : l.id); }}
            onMove={(dir) => void moveLesson(li, dir)} guard={guard} refresh={refresh}
          />
        ))}
      </div>

      {copyOpen && <CopyDayModuleModal mode="module-to-day" sourceId={m.id} sourceName={m.module_name} onClose={() => setCopyOpen(false)} onCopied={() => setCopiedTick((t) => t + 1)} />}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3">
          <span className="text-xs font-semibold text-slate-500">Add:</span>
          <button type="button" onClick={() => void add('video')} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">🎬 Video</button>
          <button type="button" onClick={() => void add('text')} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">📄 Reading page</button>
          <button type="button" onClick={() => void add('text', 'FAQ', 'faq')} title="A page of questions and answers (bulk upload a CSV)" className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">❓ FAQ</button>
          <button type="button" onClick={() => void add('text', 'Test', 'test')} title="A test with its own questions (by hand, with AI, or from a CSV)" className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">📝 Test</button>
          <button type="button" onClick={() => void add('document')} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">📎 File (PDF, slides…)</button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function LessonRow({ lesson, index, total, canEdit, open, onToggle, onMove, guard, refresh, startWith, courseId }: {
  courseId: string;
  lesson: SimpleLesson; index: number; total: number; canEdit: boolean; open: boolean; startWith?: 'faq' | 'test' | 'parts';
  onToggle: () => void; onMove: (dir: -1 | 1) => void;
  guard: (fn: () => Promise<void>, ok?: string) => Promise<void>; refresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState(lesson.lesson_title);
  const [content, setContent] = useState(lesson.content ?? '');
  const [parts, setParts] = useState<SectionPart[]>(readParts(lesson.parts));
  const [link, setLink] = useState(lesson.video_url ?? '');
  const [minutes, setMinutes] = useState(String(lesson.duration_minutes ?? 5));
  // a reading lesson times itself from its text until somebody types a number
  const [manual, setManual] = useState(!!lesson.duration_manual);
  const [speed, setSpeed] = useState(() => wordsPerMinute(null));
  useEffect(() => { void loadPlatformText('reading_words_per_minute').then((v) => setSpeed(wordsPerMinute(v))); }, []);
  const isReading = lesson.lesson_type === 'text';
  const autoTime = isReading && open ? autoMinutes(readingHtmls(content, parts), speed) : null;
  const minutesShown = isReading && !manual && autoTime !== null ? String(autoTime) : minutes;
  const [desc, setDesc] = useState(htmlToText(lesson.content ?? ''));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // bumped when an older version / kept draft is put back into the editors (they only reload their text when their key changes)
  const [editorTick, setEditorTick] = useState(0);
  const [savedTick, setSavedTick] = useState(0);
  const partsSig = (p: SectionPart[]) => JSON.stringify(cleanParts(p));
  // What the editors held when they were last (re)loaded: the editor may tidy the text the moment it opens, which is not a change by the person.
  const base = useRef({ content: lesson.content ?? '', parts: partsSig(readParts(lesson.parts)), desc: htmlToText(lesson.content ?? ''), openedAt: 0 });

  function resetFromLesson() {
    setParts(readParts(lesson.parts));
    setTitle(lesson.lesson_title); setContent(lesson.content ?? ''); setLink(lesson.video_url ?? ''); setMinutes(String(lesson.duration_minutes ?? 5)); setManual(!!lesson.duration_manual);
    setDesc(htmlToText(lesson.content ?? ''));
    base.current = { content: lesson.content ?? '', parts: partsSig(readParts(lesson.parts)), desc: htmlToText(lesson.content ?? ''), openedAt: base.current.openedAt };
  }

  useEffect(() => { resetFromLesson(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [lesson.id, lesson.lesson_title, lesson.content, lesson.video_url, lesson.duration_minutes, lesson.duration_manual]);
  // closing the panel throws away anything that was typed but not saved (the person was asked first); opening notes the time
  useEffect(() => { if (open) base.current.openedAt = Date.now(); else resetFromLesson(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);

  const justOpened = () => Date.now() - base.current.openedAt < 700;
  const onContent = (v: string) => { if (justOpened()) base.current.content = v; setContent(v); };
  const onParts = (next: SectionPart[]) => { if (justOpened()) base.current.parts = partsSig(next); setParts(next); };

  const dirty = open && canEdit && (
    title.trim() !== lesson.lesson_title.trim()
    || (isReading ? manual !== !!lesson.duration_manual || (manual && minutes !== String(lesson.duration_minutes ?? 5)) : minutes !== String(lesson.duration_minutes ?? 5))
    || (lesson.lesson_type === 'text' && (content !== base.current.content || partsSig(parts) !== base.current.parts))
    || (lesson.lesson_type === 'video' && link.trim() !== (lesson.video_url ?? '').trim())
    || (lesson.lesson_type !== 'text' && desc !== base.current.desc)
  );
  // The lesson reports "am I unsaved right now?" when asked - it is read at the moment of leaving, so a lesson that was saved can never be remembered as unsaved.
  const dirtyNow = useRef(false);
  dirtyNow.current = dirty;
  useEffect(() => {
    dirtyLessons.set(lesson.id, () => dirtyNow.current);
    const warn = (e: BeforeUnloadEvent) => { if (!dirtyNow.current) return; e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { dirtyLessons.delete(lesson.id); window.removeEventListener('beforeunload', warn); };
  }, [lesson.id]);

  const file = lesson.resources[0];

  // a lesson made with "🧩 Reading in parts" opens with its first part ready to fill
  useEffect(() => {
    if (startWith === 'parts' && open) setParts((p) => (p.length > 0 ? p : addPart(readParts(p))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWith, open, lesson.id]);

  /** Everything typed in this lesson, kept on the server while unsaved and after each save. */
  function safetySnapshot() {
    return { title, content, parts, link, minutes: minutesShown, manual };
  }
  function bringBack(s: { title?: string; content?: string; parts?: unknown; link?: string; minutes?: string; manual?: boolean }) {
    setTitle(s.title ?? title); setContent(s.content ?? ''); setParts(readParts(s.parts)); setLink(s.link ?? link);
    if (s.minutes !== undefined) setMinutes(String(s.minutes));
    if (s.manual !== undefined) setManual(!!s.manual);
    setEditorTick((n) => n + 1);
  }

  async function save() {
    setSaving(true);
    await guard(async () => {
      const patch: Record<string, unknown> = { lesson_title: title.trim() || 'Untitled lesson', duration_minutes: Math.max(1, Number(minutesShown) || 5) };
      if (isReading) patch.duration_manual = manual;
      if (lesson.lesson_type === 'text') { patch.content = content; patch.parts = cleanParts(parts); }
      else if (desc !== base.current.desc) patch.content = desc.trim();
      if (lesson.lesson_type === 'video') patch.video_url = link.trim();
      await repo.updateLesson(lesson.id, patch);
      // Saved: from now on this is the "nothing to save" state. (Without this, a change only inside the Parts kept being
      // reported as unsaved - the lesson's main text had not changed, so nothing reloaded the comparison.)
      base.current.content = content;
      base.current.parts = partsSig(parts);
      base.current.desc = desc;
      setTitle(String(patch.lesson_title));
      setMinutes(String(patch.duration_minutes));
      await recordSaved('lesson', lesson.id, safetySnapshot());
      setSavedTick((n) => n + 1);
      await refresh();
    }, 'Saved');
    setSaving(false);
  }

  async function saveAndPreview() {
    await save();
    setPreviewing(true);
  }

  async function duplicate() {
    await guard(async () => { await repo.duplicateLesson(lesson.id); await refresh(); }, 'Lesson copied — it is right below the original');
  }

  // A lesson still called "New lesson" (or empty) is named after its file; a title the person typed is kept.
  const titleFor = (f: File) => {
    const typed = title.trim();
    return typed && typed !== 'New lesson' ? typed : f.name.replace(/\.[^.]+$/, '');
  };

  async function uploadVideoFile(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    await guard(async () => {
      const r = await uploadVideo(f);
      setLink(r.url);
      await repo.updateLesson(lesson.id, { video_url: r.url, lesson_title: titleFor(f) });
      await refresh();
    }, 'Video uploaded');
    setUploading(false);
  }

  async function uploadFile(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    await guard(async () => {
      const r = await uploadDocument(f);
      await repo.setLessonFile(lesson.id, r.url, r.fileName || f.name, resourceTypeFor(f.name));
      await repo.updateLesson(lesson.id, { lesson_title: titleFor(f) });
      await refresh();
    }, 'File uploaded');
    setUploading(false);
  }

  async function remove() {
    const u = await repo.usageOfLessons([lesson.id]);
    if (!confirm(`${usageNote(u, 'this lesson')}Delete the lesson “${lesson.lesson_title}”? This cannot be undone.`)) return;
    await guard(async () => { await repo.deleteLesson(lesson.id); await refresh(); });
  }

  const incomplete =
    (lesson.lesson_type === 'video' && !lesson.video_url) ||
    (lesson.lesson_type === 'document' && !file) ||
    (lesson.lesson_type === 'text' && !(lesson.content ?? '').trim() && (lesson.faq_items ?? []).length === 0 && !lesson.assessment_id && readParts(lesson.parts).length === 0);

  return (
    <div>
      <div className="flex items-center gap-3 px-5 py-3">
        <span className="w-6 shrink-0 text-right text-sm font-bold text-slate-400">{index + 1}.</span>
        <span className="text-lg">{TYPE_ICON[lesson.lesson_type] ?? '📄'}</span>
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-semibold text-slate-800">{lesson.lesson_title}</span>
          <span className="text-xs text-slate-500">
            {TYPE_LABEL[lesson.lesson_type] ?? lesson.lesson_type}
            {(lesson.faq_items ?? []).length > 0 && <span className="ml-2 font-semibold text-violet-600">· + FAQ</span>}
            {lesson.assessment_id && <span className="ml-2 font-semibold text-amber-600">· + Test{lesson.test_required === false ? ' (optional)' : ''}</span>}
            {incomplete && <span className="ml-2 font-semibold text-amber-600">· needs content</span>}
            {lesson.active === false && <span className="ml-2 font-semibold text-slate-500">· hidden</span>}
          </span>
        </button>
        {canEdit && (
          <div className="flex items-center gap-1 text-slate-500">
            <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" title="Move up">↑</button>
            <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" title="Move down">↓</button>
            <button type="button" onClick={onToggle} className="rounded px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">{open ? 'Close' : 'Edit'}</button>
            <button type="button" onClick={() => void duplicate()} className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100" title="Duplicate lesson">⧉</button>
            <button type="button" onClick={() => void remove()} className="rounded px-2 py-1 text-red-500 hover:bg-red-50" title="Delete lesson">🗑</button>
          </div>
        )}
      </div>

      {open && canEdit && (
        <div className="space-y-3 bg-slate-50 px-5 py-4">
          <DraftSafety kind="lesson" itemKey={lesson.id} snapshot={safetySnapshot()} dirty={dirty} savedTick={savedTick} onRestore={bringBack} />
          <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
            <label className="text-xs font-semibold text-slate-500">Lesson title
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${INPUT} mt-1`} placeholder="e.g. Welcome" />
            </label>
            <div>
              <label className="text-xs font-semibold text-slate-500">Minutes
                <input type="number" min={1} value={minutesShown} onChange={(e) => { setMinutes(e.target.value); setManual(true); }} className={`${INPUT} mt-1`} />
              </label>
              {isReading && !manual && <p className="mt-1 text-[11px] text-emerald-700">Automatic, from the text. Type a number to change it.</p>}
              {isReading && manual && (
                <button type="button" onClick={() => setManual(false)} className="mt-1 text-left text-[11px] font-semibold text-indigo-600 hover:underline">↺ Use automatic time</button>
              )}
            </div>
          </div>

          <CardPicture label="Lesson picture" url={lesson.thumbnail || null} guard={guard} onChange={async (url) => { await repo.updateLesson(lesson.id, { thumbnail: url }); await refresh(); }} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={lesson.active !== false} onChange={() => void guard(async () => { await repo.updateLesson(lesson.id, { active: lesson.active === false }); await refresh(); }, lesson.active === false ? 'Lesson is visible to employees' : 'Lesson hidden from employees')} />
            Visible to employees <span className="text-xs text-slate-500">(untick to hide this lesson without deleting it)</span>
          </label>

          {lesson.lesson_type !== 'text' && (
            <label className="block text-xs font-semibold text-slate-500">Short description <span className="font-normal text-slate-400">(optional - shown with the {lesson.lesson_type === 'video' ? 'video' : 'file'})</span>
              <textarea value={desc} rows={3} onChange={(e) => setDesc(e.target.value)} className={`${INPUT} mt-1`} placeholder="What the employee will learn here" />
            </label>
          )}

          {lesson.lesson_type === 'video' && (
            <div className="space-y-2">
              {link && (
                <p className="truncate text-xs text-emerald-700">✓ Video added: {link}</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${BTN} cursor-pointer bg-slate-900 text-white hover:bg-slate-700 ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
                  {uploading ? 'Uploading…' : link ? 'Replace video' : 'Upload video'}
                  <input type="file" accept="video/*" className="hidden" onChange={(e) => { void uploadVideoFile(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <span className="text-xs text-slate-500">or paste a YouTube / video link:</span>
              </div>
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" className={INPUT} />
            </div>
          )}

          {lesson.lesson_type === 'text' && (
            <RichTextEditor
              value={content}
              onChange={onContent}
              onImageUpload={async (f: File) => (await uploadImage(f)).url}
              resetKey={`${lesson.id}:${editorTick}`}
              minHeight={220}
            />
          )}
          {lesson.lesson_type === 'text' && (
            <>
              <SectionPartsEditor parts={parts} onChange={onParts} onImageUpload={async (f: File) => (await uploadImage(f)).url} resetKey={`${lesson.id}:${editorTick}`} />
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => setParts((p) => addPart(readParts(p)))} className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">+ Add part</button>
                <span className="text-xs text-slate-500">A long article is easier to read in parts — the employee reads them one at a time. Press “Save lesson” to store them.</span>
              </div>
            </>
          )}

          {lesson.lesson_type === 'document' && (
            <div className="space-y-2">
              {file ? (
                <p className="text-sm text-slate-700">📎 <a href={file.file_url} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 hover:underline">{file.resource_title}</a></p>
              ) : (
                <p className="text-sm text-slate-500">No file yet.</p>
              )}
              <label className={`${BTN} inline-block cursor-pointer bg-slate-900 text-white hover:bg-slate-700 ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
                {uploading ? 'Uploading…' : file ? 'Replace file' : 'Upload file'}
                <input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip" className="hidden" onChange={(e) => { void uploadFile(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <p className="text-xs text-slate-400">PDF, Word, PowerPoint, Excel or ZIP.</p>
              {file && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={file.downloadable !== false} onChange={() => void guard(async () => { await repo.setResourceDownloadable(lesson.id, file.downloadable === false); await refresh(); }, file.downloadable === false ? 'Employees can download the file' : 'Download switched off - employees can only view it')} />
                  Employees may download this file <span className="text-xs text-slate-500">(untick = view only)</span>
                </label>
              )}
            </div>
          )}

          <LessonExtras courseId={courseId} lesson={lesson} startOn={startWith === 'faq' || startWith === 'test' ? startWith : undefined} liveContent={lesson.lesson_type === 'text' ? [content, partsText(parts, htmlToText)].filter(Boolean).join('\n\n') : undefined} guard={guard} refresh={refresh} />

          {dirty && <p className="text-xs font-semibold text-amber-700">● You have changes that are not saved yet — press “Save lesson”.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => void saveAndPreview()} disabled={saving || uploading} className={`${BTN} border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100`} title="Saves, then shows this lesson the way an employee sees it">👁 Save &amp; preview</button>
            <button type="button" onClick={onToggle} className={`${BTN} border border-slate-200 text-slate-700 hover:bg-white`}>Close</button>
            <button type="button" onClick={() => void save()} disabled={saving || uploading} className={`${BTN} bg-emerald-600 text-white hover:bg-emerald-500`}>
              {saving ? 'Saving…' : 'Save lesson'}
            </button>
          </div>
        </div>
      )}
      {previewing && <CoursePlayerPreview courseId={courseId} moduleId={lesson.module_id} lessonId={lesson.id} title={lesson.lesson_title} onClose={() => setPreviewing(false)} />}
    </div>
  );
}
