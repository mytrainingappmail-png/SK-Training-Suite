// src/components/learning/MyCourses.tsx
//
// This used to be a clickable list of the employee's own enrolled
// courses — but that let anyone open a course directly, bypassing
// whatever sequencing a Learning Path assigned it through (see
// LearningPathDetail.tsx's unlock_previous gate). It's now a read-only
// catalog of every course the company offers (so an employee can see
// "what training exists here" at a glance), with a nudge toward the
// one real place training is actually launched from.

import { useEffect, useMemo, useState } from 'react';
import { loadMyCourses }       from '../../services/myCourses/myCourseService';
import { getCurrentUser }      from '../../services/auth/session';
import { loadVisibleCoursesForEmployee } from '../../services/courseVisibility/courseVisibilityService';
import { loadCompany } from '../../services/company/companyService';
import { loadCategories, sortCategoriesByOrder } from '../../services/category/categoryService';
import SectionHeroBanner from './SectionHeroBanner';
import ThumbnailCard from '../shared/ThumbnailCard';
import CardPagination from '../shared/CardPagination';
import type { MyCourse } from '../../types/myCourse';
import type { Course, CourseLevel } from '../../types/course';
import type { Category } from '../../types/category';

const DEFAULT_CARDS_PER_PAGE = 12;

const LEVEL_STYLES: Record<CourseLevel, string> = {
  beginner:     'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  intermediate: 'bg-amber-50   text-amber-700   ring-1 ring-amber-200',
  advanced:     'bg-red-50     text-red-700     ring-1 ring-red-200',
};

function LevelBadge({ level }: { level: CourseLevel }) {
  return (
    <span className={`inline-flex flex-shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${LEVEL_STYLES[level] ?? 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'}`}>
      {level}
    </span>
  );
}

function AssignedBadge({ pct }: { pct: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-600">
      <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
      Assigned to you · {pct}%
    </span>
  );
}

/** A category section heading with a divider line, e.g.  REAL ESTATE KNOWLEDGE · 5 courses ──────── */
function SectionHeading({ name, count }: { name: string; count: number }) {
  return (
    <div className="flex items-center gap-3 pt-2">
      <span className="h-6 w-1.5 flex-shrink-0 rounded-full bg-indigo-500" aria-hidden="true" />
      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800">{name}</h3>
      <span className="flex-shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
        {count} {count === 1 ? 'course' : 'courses'}
      </span>
      <span className="h-px flex-1 bg-gradient-to-r from-slate-200 to-transparent" aria-hidden="true" />
    </div>
  );
}

const OTHER_SECTION = '__other__';

function Skeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-100" />)}
    </div>
  );
}

/** Preview: the owner / admin sees the employee's course catalog (the courses given in, nothing read from any employee). */
export interface MyCoursesPreview { courses: Course[]; onOpen: (courseId: string) => void }

function MyCourses({ preview }: { preview?: MyCoursesPreview } = {}) {
  const user = getCurrentUser();

  const [courses,  setCourses]  = useState<Course[]>([]);
  const [myCourses, setMyCourses] = useState<MyCourse[]>([]);
  const [filtered, setFiltered] = useState<Course[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');
  const [search,   setSearch]   = useState('');
  const [cardsPerPage, setCardsPerPage] = useState(DEFAULT_CARDS_PER_PAGE);
  const [page, setPage] = useState(0);
  const [toast, setToast] = useState('');
  // Categories decide the sections. If they cannot be loaded the page simply shows one list, as before.
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    let alive = true;
    loadCategories()
      .then((list) => { if (alive) setCategories(list); })
      .catch(() => { /* no sections - the plain list still works */ });
    return () => { alive = false; };
  }, []);

  function showToast() {
    setToast('Check your Learning Path for assigned courses, or contact your trainer.');
    setTimeout(() => setToast(''), 3000);
  }

  useEffect(() => {
    if (!preview) return;
    const active = preview.courses.filter((c) => c.active);
    setCourses(active); setFiltered(active); setMyCourses([]); setLoading(false); setError('');
    loadCompany().then((c) => setCardsPerPage(c?.cards_per_page || DEFAULT_CARDS_PER_PAGE)).catch(() => setCardsPerPage(DEFAULT_CARDS_PER_PAGE));
  }, [preview?.courses]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (preview) return;
    if (!user?.id) {
      setError('No active session.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    // The full company catalog, narrowed to what this employee's
    // designation is allowed to see — same visibility rule the rest of
    // the app already applies, just no longer filtered down to "only
    // what I'm enrolled in" (that's what My Learning Path is for now).
    Promise.all([loadVisibleCoursesForEmployee(user.id), loadMyCourses(user.id)])
      .then(([visibleCourses, myCourseData]) => {
        const active = visibleCourses.filter((c) => c.active);
        setCourses(active);
        setFiltered(active);
        setMyCourses(myCourseData);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load courses.');
        console.error(err);
      })
      .finally(() => setLoading(false));

    loadCompany()
      .then((c) => setCardsPerPage(c?.cards_per_page || DEFAULT_CARDS_PER_PAGE))
      .catch(() => setCardsPerPage(DEFAULT_CARDS_PER_PAGE));
  }, [user?.id]);

  useEffect(() => {
    const kw = search.trim().toLowerCase();
    setPage(0);
    if (!kw) {
      setFiltered(courses);
      return;
    }
    setFiltered(
      courses.filter(
        (c) =>
          c.course_name.toLowerCase().includes(kw) ||
          c.course_code.toLowerCase().includes(kw)
      )
    );
  }, [search, courses]);

  // Courses sorted section by section (in the admin's category order, then the admin's course order inside each),
  // so pagination keeps working and each page shows its courses under their section headings.
  const categoryOrder = useMemo(() => {
    const m = new Map<string, { index: number; name: string }>();
    sortCategoriesByOrder(categories).forEach((c, index) => m.set(c.id, { index, name: c.category_name }));
    return m;
  }, [categories]);

  const sectionOf = (course: Course) => (categoryOrder.has(course.category_id) ? course.category_id : OTHER_SECTION);
  const showSections = categoryOrder.size > 0;

  const ordered = useMemo(() => {
    if (categoryOrder.size === 0) return filtered;
    const rank = (c: Course) => categoryOrder.get(c.category_id)?.index ?? Number.MAX_SAFE_INTEGER;
    return [...filtered].sort(
      (a, b) => rank(a) - rank(b) || (a.display_order ?? 0) - (b.display_order ?? 0) || a.course_name.localeCompare(b.course_name)
    );
  }, [filtered, categoryOrder]);

  const sectionCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of ordered) {
      const key = categoryOrder.has(c.category_id) ? c.category_id : OTHER_SECTION;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [ordered, categoryOrder]);

  const totalPages = Math.max(1, Math.ceil(ordered.length / cardsPerPage));
  const pagedCourses = ordered.slice(page * cardsPerPage, (page + 1) * cardsPerPage);

  // This page's courses split into consecutive sections.
  const pageSections: { key: string; name: string; courses: Course[] }[] = [];
  for (const course of pagedCourses) {
    const key = showSections ? sectionOf(course) : OTHER_SECTION;
    const last = pageSections[pageSections.length - 1];
    if (last && last.key === key) last.courses.push(course);
    else pageSections.push({ key, name: categoryOrder.get(key)?.name ?? 'Other courses', courses: [course] });
  }

  const myCourseByCourseId = new Map(myCourses.map((m) => [m.courseId, m]));
  const assignedCount = courses.filter((c) => myCourseByCourseId.has(c.id)).length;

  return (
    <div className="space-y-6">
      <SectionHeroBanner
        title="Course Catalog"
        subtitle="Every course your company offers. Head to My Learning Path to actually start or continue one."
        statLabel={preview ? "Courses" : "Assigned to you"}
        statValue={preview ? String(courses.length) : `${assignedCount}/${courses.length}`}
      />

    <div className="rounded-2xl border-2 border-slate-200 bg-white p-8 shadow-sm">

      <div className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-700">
        <svg className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" /></svg>
        This is a browsing list — open your assigned training from <strong className="font-semibold">My Learning Path</strong>.
      </div>

      <div className="mb-6 relative">
        <svg className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
        </svg>
        <input
          className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-400/20"
          placeholder="Search by course name or code..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-600">
          {error}
        </div>
      )}

      {loading && <Skeleton />}

      {!loading && !error && filtered.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-200 py-16 text-center text-slate-400">
          {search ? `No courses match "${search}".` : 'No courses available yet.'}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <>
        <div className="space-y-8">
        {pageSections.map((section) => (
        <section key={section.key} className="space-y-4">
        {showSections && <SectionHeading name={section.name} count={sectionCounts.get(section.key) ?? section.courses.length} />}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {section.courses.map((course) => {
            const mine = myCourseByCourseId.get(course.id);
            return (
              <ThumbnailCard
                key={course.id}
                title={course.course_name}
                subtitle={course.course_code}
                thumbnailUrl={course.thumbnail}
                cornerTag={<LevelBadge level={course.level} />}
                onClick={preview ? () => preview.onOpen(course.id) : showToast}
              >
                {preview ? (
                  <span className="text-xs font-semibold text-indigo-600">Click to open the whole course</span>
                ) : mine ? (
                  <AssignedBadge pct={mine.completionPercentage} />
                ) : (
                  <span className="text-xs text-slate-400">Not assigned to you</span>
                )}
              </ThumbnailCard>
            );
          })}
        </div>
        </section>
        ))}
        </div>
        <CardPagination page={page} totalPages={totalPages} onChange={setPage} />
        </>
      )}

    </div>

    {toast && (
      <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
        {toast}
      </div>
    )}
    </div>
  );
}

export default MyCourses;
