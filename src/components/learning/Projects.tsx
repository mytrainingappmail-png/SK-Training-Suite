// src/components/learning/Projects.tsx
//
// "Projects" sidebar section — a flat, browsable list of real estate
// projects (no category grouping — every project used to need its own
// one-to-one category, which added a step without adding real value).
// Each project can show its description, downloadable brochures, and any
// Page/Test/FAQ sections an admin has added. Same visual language as
// MyCourses/LearningHome, with a more colorful/photographic
// real-estate-brochure feel.
//
// Compare mode reuses the exact same single-project detail card
// (ProjectDetailCard) stacked once per selected project, each in its own
// bordered box — not a row-by-row attribute table — so "compare" just
// means "read these side by side, one after another."

import { useEffect, useState } from 'react';
import { matchesProjectSearch } from '../../utils/projectSearch';
import { loadProjectsForEmployee } from '../../services/projects/projectsService';
import { loadCompletedProjectIds, markProjectComplete, loadFocusedProjectIds } from '../../services/realEstateProject/realEstateProjectService';
import { getCurrentUser } from '../../services/auth/session';
import { getPassedTestIds } from '../../services/induction/inductionProgressService';
import SectionHeroBanner from './SectionHeroBanner';
import ContentWatermark, { noCopyProps } from '../shared/ContentWatermark';
import AssessmentPlayer from '../assessment/AssessmentPlayer';
import ThumbnailCard from '../shared/ThumbnailCard';
import { brochureLink } from '../../utils/brochureLink';
import type { Project } from '../../services/projects/projectsService';
import TranslatableHtml from '../shared/TranslatableHtml';
import PartsReader from '../shared/PartsReader';
import SummaryPanel from '../shared/SummaryPanel';
import ProjectLocationSection from '../shared/ProjectLocationSection';
import { resolveParts } from '../../types/sectionParts';
import RatingPrompt from './RatingPrompt';

function IconBuilding({ className = 'h-7 w-7' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 21h16.5M4.5 3h9a1.5 1.5 0 0 1 1.5 1.5V21M4.5 3v18M4.5 3H3m10.5 0H15m-1.5 18V15a1.5 1.5 0 0 1 1.5-1.5h1.5A1.5 1.5 0 0 1 18 15v6M15 3l4.5 3v15M18.75 3H15M7.5 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6h1.5m-1.5 3h1.5m-1.5 3h1.5" /></svg>);
}
function IconArrowLeft({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" /></svg>);
}
function IconPdf({ className = 'h-5 w-5' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" /></svg>);
}
function IconDownload({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>);
}
function IconScale({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18M12 3l-5.5 3M12 3l5.5 3m-11 0-3 6a4 4 0 0 0 8 0l-3-6h-2Zm11 0-3 6a4 4 0 0 0 8 0l-3-6h-2Z" /></svg>);
}
function IconX({ className = 'h-4 w-4' }: { className?: string }) {
  return (<svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>);
}

const MAX_COMPARE = 3;

// Rotating gradient palette so the project grid reads as colorful and
// distinct, even with no per-project photo available.
const GRADIENTS = [
  'from-indigo-500 to-violet-500',
  'from-rose-500 to-orange-400',
  'from-emerald-500 to-teal-400',
  'from-sky-500 to-cyan-400',
  'from-amber-500 to-yellow-400',
  'from-fuchsia-500 to-pink-500',
];

// One "Download" button for a project's brochure(s). One file: it downloads (or, for a Google Drive link, opens Drive in
// a new tab). Several uploaded files: the same single button downloads them one after another.
function BrochureDownload({ brochures, small = false }: { brochures: { fileUrl: string; title: string }[]; small?: boolean }) {
  if (brochures.length === 0) return null;
  const links = brochures.map((b) => brochureLink(b.fileUrl, b.title));
  const cls = small
    ? 'inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow-md active:scale-95'
    : 'inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-500 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:shadow-md active:scale-95';
  const inner = (
    <>
      <IconPdf className={small ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      Download
      <IconDownload className={small ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
    </>
  );
  if (links.length === 1) {
    const l = links[0];
    return (
      <a href={l.href} {...(l.direct ? { download: l.fileName } : { target: '_blank', rel: 'noopener noreferrer' })} className={cls}>
        {inner}
      </a>
    );
  }
  async function downloadAll() {
    for (const l of links) {
      const a = document.createElement('a');
      a.href = l.href;
      if (l.direct) a.download = l.fileName; else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      document.body.appendChild(a);
      a.click();
      a.remove();
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  return <button type="button" onClick={downloadAll} className={cls}>{inner}</button>;
}

function Skeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-slate-100" />)}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The single-project detail — used both for "open one project" and,
// stacked, for "compare N projects". Owns its own expand/collapse state
// so multiple instances on screen at once never fight over one toggle.
// ─────────────────────────────────────────────────────────────────────────────

interface ProjectDetailCardProps {
  project: Project;
  gradient: string;
  completed: boolean;
  marking: boolean;
  onMarkComplete: () => void;
  onLaunchQuiz: (assessmentId: string) => void;
  /** Tests (by assessment id) this employee has already passed - for the tests added inside reading sections. */
  passedIds?: Set<string>;
  indexBadge?: number;
  onRemove?: () => void;
  /** The owner's / admin's preview: nothing is recorded. */
  preview?: boolean;
}

export function ProjectDetailCard({
  project, gradient, completed, marking, onMarkComplete, onLaunchQuiz, passedIds, indexBadge, onRemove, preview = false,
}: ProjectDetailCardProps) {
  // Tests added inside reading sections: the employee reads, then starts the test right there.
  const attachedTests = project.sections.filter((s) => s.section_type === 'page' && !!s.assessment_id);
  const attachedPending = attachedTests.filter((s) => s.test_required !== false && !passedIds?.has(s.assessment_id!));
  const hasFinalTest = project.sections.some((s) => s.section_type === 'test');
  const needsCompleteBox = !completed && (hasFinalTest || attachedTests.some((s) => s.test_required !== false));
  // everything is open from the start - the whole project reads like a skill; a section can still be folded
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set(project.sections.filter((s) => s.section_type === 'page').map((s) => `page-${s.id}`)));

  function toggleKey(key: string) {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm">
      <div className={`relative bg-gradient-to-r ${gradient} px-8 py-8 text-white`}>
        {indexBadge !== undefined && (
          <span className="absolute left-8 top-6 rounded-full bg-black/40 px-2.5 py-0.5 text-xs font-bold">#{indexBadge}</span>
        )}
        {onRemove && (
          <button
            onClick={onRemove}
            aria-label="Remove from comparison"
            className="absolute right-6 top-6 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-slate-600 shadow transition hover:bg-white"
          >
            <IconX className="h-4 w-4" />
          </button>
        )}
        <div className={`flex items-center gap-4 ${indexBadge !== undefined ? 'mt-6' : ''}`}>
          <div className="h-20 w-20 flex-shrink-0 overflow-hidden rounded-2xl bg-white/20 backdrop-blur-sm">
            {project.thumbnail ? (
              <img src={project.thumbnail} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center"><IconBuilding className="h-9 w-9" /></div>
            )}
          </div>
          <div>
            <h2 className="text-2xl font-bold">{project.projectName}</h2>
            {project.shortDescription && <p className="mt-1 text-sm text-white/80">{project.shortDescription}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-5 p-8">
        {project.fullDescription && (
          <div>
            <SummaryPanel html={project.fullDescription} label="⚡ Summarise this project" />
            <TranslatableHtml
              className="prose prose-sm max-w-none overflow-x-auto rounded-xl bg-slate-50 p-4 text-sm leading-relaxed [&_table]:w-full [&_table]:min-w-[420px] [&_td]:border [&_td]:border-slate-200 [&_td]:p-2 [&_th]:border [&_th]:border-slate-200 [&_th]:p-2"
              html={project.fullDescription}
            />
          </div>
        )}

        {project.brochures.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <BrochureDownload brochures={project.brochures.map((b) => ({ fileUrl: b.fileUrl, title: b.title }))} />
          </div>
        )}

        <ProjectLocationSection latitude={project.latitude} longitude={project.longitude} label={project.locationLabel} places={project.nearbyPlaces} name={project.projectName} />

        {project.sections.length > 0 && (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            {project.sections.map((section) => {
              if (section.section_type === 'page') {
                const key = `page-${section.id}`;
                return (
                  <div key={section.id}>
                    <button
                      onClick={() => toggleKey(key)}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-slate-700 hover:underline"
                    >
                      {openKeys.has(key) ? '▼' : '▶'} {section.title}
                      {(section.faq_items ?? []).length > 0 && <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">+ FAQ</span>}
                      {section.assessment_id && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">{passedIds?.has(section.assessment_id) ? '✓ Test passed' : '+ Test'}</span>}
                    </button>
                    {openKeys.has(key) && (() => {
                      const readable = resolveParts(section.page_content, section.parts);
                      const watermark = { enabled: section.watermark_enabled, text: section.watermark_text, orientation: section.watermark_orientation, opacity: section.watermark_opacity };
                      const hasExtras = (section.faq_items ?? []).length > 0 || !!section.assessment_id;
                      // the section's questions & answers and its test come after the reading
                      const extras = (
                        <>
                      {(section.faq_items ?? []).length > 0 && (
                        <div className="mt-3 space-y-2">
                          <p className="text-sm font-bold text-slate-800">Questions &amp; answers</p>
                          {section.faq_items.map((item, i) => {
                            const fkey = `pfaq-${section.id}-${i}`;
                            return (
                              <div key={fkey} className="rounded-xl bg-slate-50 p-3">
                                <button onClick={() => toggleKey(fkey)} className="flex w-full items-center justify-between text-left text-sm font-medium text-slate-700">
                                  {item.question}
                                  <span className="ml-2 flex-shrink-0 text-slate-400">{openKeys.has(fkey) ? '−' : '+'}</span>
                                </button>
                                {openKeys.has(fkey) && <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.answer}</p>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {section.assessment_id && (() => {
                        const passed = !!passedIds?.has(section.assessment_id!);
                        return (
                          <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 ${passed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
                            <div className="min-w-0">
                              <p className={`text-sm font-bold ${passed ? 'text-emerald-900' : 'text-amber-900'}`}>{passed ? '✓ Test passed — well done!' : '📝 Test on this section'}</p>
                              <p className={`mt-0.5 text-xs ${passed ? 'text-emerald-700' : 'text-amber-800'}`}>
                                {passed ? 'You can take it again if you want to improve your score.' : section.test_required !== false ? 'Read the section above, then start the test. You need to pass it before you can mark this project complete.' : 'Read the section above, then start the test whenever you are ready.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onLaunchQuiz(section.assessment_id!)}
                              className={`flex-shrink-0 rounded-xl px-5 py-2.5 text-sm font-bold shadow-sm transition active:scale-95 ${passed ? 'border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50' : 'bg-amber-500 text-white hover:bg-amber-600'}`}
                            >
                              {passed ? 'Take again' : 'Start Test'}
                            </button>
                          </div>
                        );
                      })()}
                        </>
                      );
                      if (readable.length > 0) {
                        return (
                          <div className="mt-3">
                            <PartsReader key={section.id} progressKey={preview ? undefined : `project:${section.id}`} parts={readable} watermark={watermark} noCopy={section.no_copy} endSlot={hasExtras ? extras : undefined} endUnlocked={!!section.assessment_id && !!passedIds?.has(section.assessment_id)} />
                          </div>
                        );
                      }
                      return (
                        <>
                      <div className="mt-2"><SummaryPanel html={section.page_content} /></div>
                      <div className="relative">
                        <TranslatableHtml
                          className="prose prose-sm mt-2 max-w-none rounded-xl bg-slate-50 p-4 text-sm leading-relaxed [&_table]:w-full [&_td]:border [&_td]:border-slate-200 [&_td]:p-2"
                          html={section.page_content}
                          {...noCopyProps(section.no_copy)}
                        />
                        <ContentWatermark config={{ enabled: section.watermark_enabled, text: section.watermark_text, orientation: section.watermark_orientation, opacity: section.watermark_opacity }} />
                      </div>
                          {extras}
                        </>
                      );
                    })()}
                  </div>
                );
              }
              if (section.section_type === 'faq') {
                return (
                  <div key={section.id}>
                    <p className="mb-2 text-sm font-semibold text-slate-700">{section.title}</p>
                    <div className="space-y-2">
                      {section.faq_items.map((item, i) => {
                        const key = `faq-${section.id}-${i}`;
                        return (
                          <div key={key} className="rounded-xl bg-slate-50 p-3">
                            <button
                              onClick={() => toggleKey(key)}
                              className="flex w-full items-center justify-between text-left text-sm font-medium text-slate-700"
                            >
                              {item.question}
                              <span className="ml-2 flex-shrink-0 text-slate-400">{openKeys.has(key) ? '−' : '+'}</span>
                            </button>
                            {openKeys.has(key) && (
                              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.answer}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              }
              // section_type === 'test' - written and styled like a skill's test
              const testPassed = !!section.assessment_id && !!passedIds?.has(section.assessment_id);
              return (
                <div key={section.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 sm:p-5 ${!completed ? 'border-slate-200 bg-slate-50' : testPassed ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
                  <div className="min-w-0">
                    <p className={`text-sm font-bold ${!completed ? 'text-slate-500' : testPassed ? 'text-emerald-900' : 'text-amber-900'}`}>
                      {!completed ? '🔒 ' : testPassed ? '✓ ' : '📝 '}{section.title}
                    </p>
                    <p className={`mt-0.5 text-xs ${!completed ? 'text-slate-400' : testPassed ? 'text-emerald-700' : 'text-amber-800'}`}>
                      {!completed
                        ? 'Read the project above and mark it complete to unlock this test.'
                        : testPassed
                        ? 'Test passed — well done! You can take it again if you want to improve your score.'
                        : `Take this test to confirm you've gone through ${project.projectName}.`}
                    </p>
                  </div>
                  {section.assessment_id && (
                    <button
                      onClick={() => completed && onLaunchQuiz(section.assessment_id!)}
                      disabled={!completed}
                      className={`flex-shrink-0 rounded-xl px-5 py-2.5 text-sm font-bold shadow-sm transition active:scale-95 ${
                        !completed ? 'cursor-not-allowed bg-slate-200 text-slate-400' : testPassed ? 'border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50' : 'bg-amber-500 text-white hover:bg-amber-600'
                      }`}
                    >
                      {!completed ? 'Locked' : testPassed ? 'Take again' : 'Start Test'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {needsCompleteBox && (
          <div className="rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50 p-4 text-center">
            <p className="mb-3 text-sm font-medium text-indigo-900">
              {attachedPending.length > 0
                ? `Pass the test${attachedPending.length > 1 ? 's' : ''} inside ${attachedPending.map((s) => `“${s.title}”`).join(', ')} first, then mark this project complete.`
                : hasFinalTest
                ? 'Read through this project, then mark it complete to unlock the mandatory test.'
                : 'You have passed the tests in this project. Mark it complete.'}
            </p>
            <button
              onClick={onMarkComplete}
              disabled={marking || attachedPending.length > 0}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {marking ? 'Marking…' : '✓ Mark Project as Complete'}
            </button>
          </div>
        )}

        {completed && <RatingPrompt kind="project" itemId={project.projectId} title={project.projectName} preview={preview} />}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Compare-mode card — a stripped-down version of the detail card: just
// the header and description, no FAQ/test/page sections (those stay in
// the full single-project view). Sits side by side as a grid column,
// not stacked full-width, so it actually reads like a comparison.
// ─────────────────────────────────────────────────────────────────────────────

interface ProjectCompareCardProps {
  project: Project;
  gradient: string;
  indexBadge: number;
  onRemove: () => void;
}

function ProjectCompareCard({ project, gradient, indexBadge, onRemove }: ProjectCompareCardProps) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-sm">
      <div className={`relative bg-gradient-to-r ${gradient} px-5 py-5 text-white`}>
        <span className="absolute left-4 top-4 rounded-full bg-black/40 px-2.5 py-0.5 text-xs font-bold">#{indexBadge}</span>
        <button
          onClick={onRemove}
          aria-label="Remove from comparison"
          className="print:hidden absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-slate-600 shadow transition hover:bg-white"
        >
          <IconX className="h-3.5 w-3.5" />
        </button>
        <div className="mt-6 flex items-center gap-3">
          <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-white/20 backdrop-blur-sm">
            {project.thumbnail ? (
              <img src={project.thumbnail} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center"><IconBuilding className="h-6 w-6" /></div>
            )}
          </div>
          <h2 className="text-base font-bold leading-snug">{project.projectName}</h2>
        </div>
      </div>

      <div className="flex-1 space-y-4 p-5">
        {project.shortDescription && (
          <p className="text-sm font-medium text-slate-700">{project.shortDescription}</p>
        )}
        {project.fullDescription && (
          <TranslatableHtml
            className="prose prose-sm max-w-none overflow-x-auto text-sm leading-relaxed text-slate-600 [&_table]:w-full [&_table]:min-w-[320px] [&_td]:border [&_td]:border-slate-200 [&_td]:p-1.5 [&_td]:text-xs [&_th]:border [&_th]:border-slate-200 [&_th]:p-1.5 [&_th]:text-xs print:overflow-visible print:[&_table]:min-w-0"
            html={project.fullDescription}
          />
        )}

        {project.brochures.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            <BrochureDownload brochures={project.brochures.map((b) => ({ fileUrl: b.fileUrl, title: b.title }))} small />
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Projects
// ─────────────────────────────────────────────────────────────────────────────

interface ProjectsProps {
  /** Show only these projects, in this order (used by an Induction "Focused projects" card). */
  onlyProjectIds?: string[];
  /** Inside another screen: no page banner. */
  embedded?: boolean;
  /** The owner's / admin's preview of the whole Projects screen: nothing is read from or saved to anyone's record. */
  preview?: boolean;
}

function Projects({ onlyProjectIds, embedded = false, preview = false }: ProjectsProps = {}) {
  const user = getCurrentUser();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  /** How many project cards are drawn — more load on request, so a long list stays quick on a phone. */
  const [shownCount, setShownCount] = useState(24);
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [activeTestAssessmentId, setActiveTestAssessmentId] = useState<string | null>(null);
  const [completedProjectIds, setCompletedProjectIds] = useState<Set<string>>(new Set());
  const [passedIds, setPassedIds] = useState<Set<string>>(new Set());
  /** The company's focused projects, and which group the employee is looking at. */
  const [focusedIds, setFocusedIds] = useState<Set<string>>(new Set());
  const [group, setGroup] = useState<'all' | 'focused' | 'others'>('all');
  const [markingProjectId, setMarkingProjectId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareView, setShowCompareView] = useState(false);
  const [compareToast, setCompareToast] = useState('');
  const [previewToast, setPreviewToast] = useState('');

  function showPreviewToast(m: string) {
    setPreviewToast(m);
    setTimeout(() => setPreviewToast(''), 3000);
  }

  function toggleCompareMode() {
    setCompareMode((v) => !v);
    setCompareIds([]);
    setShowCompareView(false);
  }

  function toggleCompareSelection(projectId: string) {
    setCompareIds((prev) => {
      if (prev.includes(projectId)) return prev.filter((id) => id !== projectId);
      if (prev.length >= MAX_COMPARE) {
        setCompareToast(`You can compare up to ${MAX_COMPARE} projects at a time.`);
        setTimeout(() => setCompareToast(''), 2200);
        return prev;
      }
      return [...prev, projectId];
    });
  }

  const compareProjects = compareIds
    .map((id) => projects.find((p) => p.projectId === id))
    .filter((p): p is Project => !!p);

  useEffect(() => {
    if (!preview && !user?.id) {
      setError('No active session.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    // in a preview there is no employee: the shared (all-branch) projects are shown, exactly as an employee without a branch sees them
    loadProjectsForEmployee(user?.id ?? 'preview', preview ? null : (user?.branchId || null), { includeInduction: !!onlyProjectIds })
      .then((all) => {
        const shown = onlyProjectIds
          ? onlyProjectIds.map((id) => all.find((p) => p.projectId === id)).filter((p): p is Project => !!p)
          : all;
        setProjects(shown);
        void refreshPassed(shown);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load projects.'))
      .finally(() => setLoading(false));
    if (!preview && user?.id) loadCompletedProjectIds(user.id).then((ids) => setCompletedProjectIds(new Set(ids))).catch(() => {});
    if (!onlyProjectIds) loadFocusedProjectIds().then(setFocusedIds).catch(() => {});
  }, [user?.id, preview, (onlyProjectIds ?? []).join(',')]);

  /** Which of the tests added inside reading sections this employee has passed. */
  async function refreshPassed(list: Project[] = projects) {
    if (preview || !user?.id) return;
    const ids = list.flatMap((p) => p.sections).filter((s) => (s.section_type === 'page' || s.section_type === 'test') && s.assessment_id).map((s) => s.assessment_id!);
    if (ids.length === 0) return;
    try { setPassedIds(await getPassedTestIds(user.id, ids)); } catch { /* the badge simply stays off */ }
  }

  async function handleMarkComplete(projectId: string) {
    if (preview) { showPreviewToast('Preview: marked here only - nothing was saved.'); setCompletedProjectIds((prev) => new Set(prev).add(projectId)); return; }
    if (!user?.id) return;
    setMarkingProjectId(projectId);
    try {
      await markProjectComplete(projectId, user.id, user.companyId ?? '');
      setCompletedProjectIds((prev) => new Set(prev).add(projectId));
    } finally {
      setMarkingProjectId(null);
    }
  }

  const searched = projects.filter((p) => matchesProjectSearch(search, [p.projectName], [p.shortDescription]));
  // Focused projects come first; the filter chips only appear when the company has marked at least one
  const hasFocus = !onlyProjectIds && projects.some((p) => focusedIds.has(p.projectId));
  const focusedList = searched.filter((p) => focusedIds.has(p.projectId));
  const otherList = searched.filter((p) => !focusedIds.has(p.projectId));
  const filtered = !hasFocus || group === 'all' ? [...focusedList, ...otherList] : group === 'focused' ? focusedList : otherList;
  const visible = filtered.slice(0, shownCount);
  const showGroups = hasFocus && group === 'all' && focusedList.length > 0 && otherList.length > 0;

  function renderCard(project: Project) {
    const selected = compareIds.includes(project.projectId);
    const selectionOrder = compareIds.indexOf(project.projectId);
    const focused = focusedIds.has(project.projectId);
    return (
      <div key={project.projectId} className={`w-full [&>button]:w-full ${selected ? 'rounded-2xl ring-2 ring-indigo-500' : ''}`}>
        <ThumbnailCard
          fullImage
          title={project.projectName}
          subtitle={project.shortDescription}
          thumbnailUrl={project.thumbnail}
          onClick={() => compareMode ? toggleCompareSelection(project.projectId) : setOpenProjectId(project.projectId)}
          cornerTag={focused ? <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-900 shadow">⭐ Focus</span> : undefined}
          badge={selected ? (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white shadow">
              {selectionOrder + 1}
            </span>
          ) : undefined}
        />
      </div>
    );
  }

  const openProject = projects.find((p) => p.projectId === openProjectId) ?? null;
  const openProjectIndex = projects.findIndex((p) => p.projectId === openProjectId);
  const openGradient = GRADIENTS[Math.max(openProjectIndex, 0) % GRADIENTS.length];

  if (showCompareView && compareProjects.length >= 2) {
    return (
      <div className="space-y-6">
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setShowCompareView(false)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800"
          >
            <IconArrowLeft className="h-3.5 w-3.5" /> Back to Projects
          </button>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-600">
              <IconScale className="h-3.5 w-3.5" /> Comparing {compareProjects.length} Projects
            </div>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <IconDownload className="h-3.5 w-3.5" /> Download as PDF
            </button>
          </div>
        </div>

        {/* Only shown when actually printing — the on-screen header above
            (with its Back/Download buttons) is hidden then, so the PDF
            still needs its own title. */}
        <div className="hidden print:block">
          <h1 className="text-xl font-bold text-slate-900">Project Comparison — {compareProjects.map((p) => p.projectName).join(" vs. ")}</h1>
          <p className="mt-1 text-xs text-slate-500">Generated {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</p>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 lg:grid-cols-3 print:grid-cols-1 print:gap-8">
          {compareProjects.map((p, i) => (
            <ProjectCompareCard
              key={p.projectId}
              project={p}
              gradient={GRADIENTS[projects.findIndex((x) => x.projectId === p.projectId) % GRADIENTS.length]}
              indexBadge={i + 1}
              onRemove={() => setCompareIds((prev) => prev.filter((id) => id !== p.projectId))}
            />
          ))}
        </div>
      </div>
    );
  }

  if (openProject) {
    return (
      <>
      <button onClick={() => setOpenProjectId(null)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-800">
        <IconArrowLeft className="h-3.5 w-3.5" /> Back to Projects
      </button>
      <ProjectDetailCard
        project={openProject}
        gradient={openGradient}
        completed={completedProjectIds.has(openProject.projectId)}
        marking={markingProjectId === openProject.projectId}
        onMarkComplete={() => handleMarkComplete(openProject.projectId)}
        onLaunchQuiz={preview ? () => showPreviewToast('Preview: the employee takes the test here. Nothing is recorded.') : setActiveTestAssessmentId}
        passedIds={passedIds}
        preview={preview}
      />
      {previewToast && <div className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">{previewToast}</div>}

      {activeTestAssessmentId && user?.id && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-0 backdrop-blur-sm sm:p-4">
          <div className="mx-auto max-w-4xl rounded-none bg-white p-0 shadow-2xl sm:rounded-2xl sm:p-6">
            <AssessmentPlayer
              assessmentId={activeTestAssessmentId}
              employeeId={user.id}
              onFinish={() => { setActiveTestAssessmentId(null); void refreshPassed(); }}
            />
          </div>
        </div>
      )}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {!embedded && (
        <SectionHeroBanner
          title="Projects"
          subtitle="Browse training by project, with brochures to download."
          statLabel="Projects"
          statValue={projects.length}
        />
      )}

    <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input
          className="min-w-[200px] flex-1 rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
          placeholder="Search by project name, area or sector…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setShownCount(24); }}
        />
        <button
          onClick={toggleCompareMode}
          className={`inline-flex flex-shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition active:scale-95 ${
            compareMode
              ? 'bg-slate-800 text-white hover:bg-slate-900'
              : 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white hover:shadow-md'
          }`}
        >
          {compareMode ? <IconX className="h-4 w-4" /> : <IconScale className="h-4 w-4" />}
          {compareMode ? 'Cancel Compare' : 'Compare Projects'}
        </button>
      </div>

      {hasFocus && (
        <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Project groups">
          {([
            ['all', 'All projects', projects.length],
            ['focused', '⭐ Focused projects', projects.filter((p) => focusedIds.has(p.projectId)).length],
            ['others', 'Other projects', projects.filter((p) => !focusedIds.has(p.projectId)).length],
          ] as const).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={group === key}
              onClick={() => { setGroup(key); setShownCount(24); }}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${group === key ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {label} <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[11px] ${group === key ? 'bg-white/25' : 'bg-white'}`}>{n}</span>
            </button>
          ))}
        </div>
      )}

      {compareMode && (
        <div className="mb-5 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-700">
          Pick up to {MAX_COMPARE} projects to compare — tap a card to select it.
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-600">{error}</div>
      )}

      {loading && <Skeleton />}

      {!loading && !error && filtered.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-200 py-16 text-center text-slate-400">
          {search ? `No projects match "${search}".` : onlyProjectIds ? 'No focused projects are available here yet.' : 'No projects available yet.'}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && !showGroups && (
        <div className={`grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 ${compareMode ? 'pb-20' : ''}`}>
          {visible.map(renderCard)}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && showGroups && (
        <div className={compareMode ? 'pb-20' : ''}>
          {([
            ['⭐ Focused projects', visible.filter((p) => focusedIds.has(p.projectId))],
            ['Other projects', visible.filter((p) => !focusedIds.has(p.projectId))],
          ] as const).map(([label, list]) => list.length > 0 && (
            <div key={label} className="mb-8 last:mb-0">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">{label} <span className="font-semibold text-slate-400">· {list.length}</span></h3>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map(renderCard)}</div>
            </div>
          ))}
        </div>
      )}

      {!loading && !error && filtered.length > shownCount && (
        <div className="mt-5 text-center">
          <p className="mb-2 text-xs text-slate-400">Showing {shownCount} of {filtered.length} projects</p>
          <button
            type="button"
            onClick={() => setShownCount((n) => n + 24)}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600 shadow-sm hover:bg-slate-50"
          >
            Show more
          </button>
        </div>
      )}

    </div>

    {compareMode && compareIds.length > 0 && (
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-4 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {compareProjects.map((p) => (
              <span key={p.projectId} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs font-semibold text-slate-700">
                {p.projectName}
                <button onClick={() => toggleCompareSelection(p.projectId)} aria-label="Remove" className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600">
                  <IconX className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <button
            onClick={() => setShowCompareView(true)}
            disabled={compareIds.length < 2}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:shadow-md active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <IconScale className="h-4 w-4" /> Compare {compareIds.length > 0 ? `(${compareIds.length})` : ''}
          </button>
        </div>
      </div>
    )}

    {compareToast && (
      <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
        {compareToast}
      </div>
    )}
    </div>
  );
}

export default Projects;
