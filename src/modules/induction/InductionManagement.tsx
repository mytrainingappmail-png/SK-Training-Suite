// src/modules/induction/InductionManagement.tsx
//
// Admin management for the Induction module — deliberately modeled on
// RealEstateProjectManagement.tsx (flat Days instead of Projects, Page/Test
// sections, drag-and-drop reorder). Test sections auto-create their own
// private, per-section assessment+questions (never picked from the shared,
// company-wide Assessment pool used by Courses) — plus CSV bulk import and
// a downloadable sample CSV for fast question entry.

import { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  loadDays, saveDay, editDay, removeDay, reorderDays,
  loadSectionsForDay, saveSection, editSection, removeSection, reorderSections, loadHiddenSectionIds, setSectionHidden,
  loadAssignments, assignEmployee, markAssignmentComplete, reactivateAssignment, removeAssignment,
  cloneDayToBranch,
} from '../../services/induction/inductionService';
import {
  loadAssessments, createAssessment as createAssessmentSvc,
  saveAssessment as saveAssessmentSettings, removeAssessment as removeAssessmentSvc,
} from '../../services/assessment/assessmentService';
import {
  loadQuestionsWithOptions, createQuestionsBulk,
} from '../../services/question/questionService';
import { employeeService } from '../../services/employee/employeeService';
import { branchService } from '../../services/branch/branchService';
import { getCurrentUser } from '../../services/auth/session';
import { loadCompany } from '../../services/company/companyService';
import RichTextEditor from '../../components/shared/RichTextEditor';
import { fitCardImage } from '../../utils/fitCardImage';
import InductionDayPreview from './InductionDayPreview';
import LocationPicker from '../../components/shared/LocationPicker';
import InductionCardProjects from './InductionCardProjects';
import DayModuleLinksBar from '../../components/shared/DayModuleLinksBar';
import CopyDayModuleModal from '../../components/shared/CopyDayModuleModal';
import CopyDaysToNewCourseModal from '../../components/shared/CopyDaysToNewCourseModal';
import InductionPreview from './InductionPreview';
import { loadDayModuleLinks, syncDayModuleCopy } from '../../services/induction/inductionCourseCopyService';
import { loadStaleDayModuleCopies, syncDayModuleCopiesAuto } from '../../services/induction/inductionCourseCopyService';
import InductionCompletionSettings from './InductionCompletionSettings';
import { RequirementSelect, AcknowledgeSettings, FeedbackBuilder, TaskSettings, ContactSettings } from './cards/CardSettingsEditors';
import InductionResponsesModal from './cards/InductionResponsesModal';
import { COMPLETABLE_TYPES, isFormCard, newQuestionId, standardFeedbackQuestions } from '../../utils/inductionCards';
import TestQuestionsEditor from '../../components/shared/TestQuestionsEditor';
import { htmlToText } from '../../utils/htmlToText';
import FaqItemsEditor from '../../components/shared/FaqItemsEditor';
import SectionPartsEditor from '../../components/shared/SectionPartsEditor';
import { addPart, cleanParts, partsText, readParts } from '../../types/sectionParts';
import { locationLabel } from '../../constants/locations';
import { dayLabels, isStandaloneDay, nextInOrder, refName, withLabel } from '../../utils/inductionDayLabel';
import type { WatermarkConfig, ContentProtectionPatch } from '../../components/shared/ContentWatermark';
import { protectionPatchFromCompany, DEFAULT_WATERMARK } from '../../components/shared/ContentWatermark';
import { uploadImage } from '../../services/contentEditor/contentEditorService';
import type { InductionDay, InductionDaySection, InductionSectionType, InductionAssignment, InductionFaqItem, InductionUnlockMode, InductionCardConfig, InductionRequirement } from '../../types/induction';
import { defaultAssessmentForm } from '../../types/assessment';
import type { Question, QuestionWithOptionsForm } from '../../types/question';
import { defaultQuestionForm } from '../../types/question';
import type { Employee } from '../../types/employee';
import type { Branch } from '../../types/branch';
import type { Company } from '../../types/company';
import { useLockedRoots, LockedNotice, OwnerLockSwitch, AskOwnerButton, OwnerUpdatedBadge } from '../../components/shared/OwnerLock';
import DraftSafety from '../../components/shared/DraftSafety';
import { deleteDraft, recordSaved } from '../../services/contentSafety/contentSafetyService';
import { LOCKED_MESSAGE } from '../../services/ownerLock/ownerLockService';
import { ownCompanyId } from '../../utils/ownCompany';

// How a Day opens for employees — the admin picks this day by day.
const UNLOCK_CHOICES: { value: InductionUnlockMode; title: string; short: string; help: string }[] = [
  { value: 'anytime', title: 'Anytime — open from the start', short: 'Opens anytime', help: 'No conditions at all. Good for short things like a company overview.' },
  { value: 'after_previous', title: 'As soon as the previous day is done', short: 'After previous day', help: 'Opens right after the previous day is completed and its test passed — no waiting for another date.' },
  { value: 'next_day', title: 'On the next date', short: 'Next date', help: 'One new day per calendar date: the employee comes back the day after finishing the previous day.' },
];

const INPUT_CLS ='w-full rounded-lg bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/40';

async function uploadInlineImage(file: File): Promise<string> {
  const { url } = await uploadImage(file);
  return url;
}

// ── CSV bulk import/export for Induction Test questions — 4-option MCQ only,
// matching the simple in-line question builder below (native, no dependency,
// same technique as AssessmentManagement's CSV import). ──────────────────────
const TEST_CSV_HEADER = ['question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option', 'marks'];

function parseTestCsv(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '')));
}

function csvToTestQuestionForms(text: string, assessmentId: string, startOrder: number): QuestionWithOptionsForm[] {
  const rows = parseTestCsv(text);
  if (rows.length === 0) return [];
  const dataRows = rows[0][0]?.toLowerCase() === 'question_text' ? rows.slice(1) : rows;
  return dataRows.map((row, i) => {
    const [questionText, optA, optB, optC, optD, correctRaw, marksRaw] = row;
    const optionTexts = [optA, optB, optC, optD].filter((t): t is string => !!t && t.trim().length > 0);
    const correctLetter = (correctRaw ?? 'A').trim().toUpperCase();
    const correctIndex = ['A', 'B', 'C', 'D'].indexOf(correctLetter);
    const options = optionTexts.map((text, idx) => ({ option_text: text, is_correct: idx === (correctIndex >= 0 ? correctIndex : 0), display_order: idx + 1 }));
    return {
      ...defaultQuestionForm,
      assessment_id: assessmentId,
      question_code: `IND-${Date.now().toString(36).toUpperCase()}-${i}`,
      question_text: questionText ?? '',
      marks: Number(marksRaw) > 0 ? Number(marksRaw) : 1,
      display_order: startOrder + i,
      options: options.length >= 2 ? options : defaultQuestionForm.options,
    };
  }).filter((q) => q.question_text.trim().length > 0);
}

function testQuestionsToCsv(questions: Question[], optionsByQuestion: Record<string, { option_text: string; is_correct: boolean }[]>): string {
  const lines = questions.map((q) => {
    const opts = optionsByQuestion[q.id] ?? [];
    const correctIndex = opts.findIndex((o) => o.is_correct);
    return [
      `"${q.question_text.replace(/"/g, '""')}"`,
      opts[0]?.option_text ?? '', opts[1]?.option_text ?? '', opts[2]?.option_text ?? '', opts[3]?.option_text ?? '',
      correctIndex >= 0 ? 'ABCD'[correctIndex] : 'A',
      String(q.marks),
    ].join(',');
  });
  return [TEST_CSV_HEADER.join(','), ...lines].join('\n');
}

function sampleTestCsv(): string {
  return [
    TEST_CSV_HEADER.join(','),
    ['"What is RERA?"', 'A real estate law', 'A tax slab', 'A bank scheme', 'A loan type', 'A', '1'].join(','),
    ['"Carpet area excludes"', 'Walls', 'Balcony', 'Kitchen', 'Bedroom', 'B', '1'].join(','),
  ].join('\n');
}

// ── CSV bulk import/export for FAQ sections — 2 columns (question, answer). ──
const FAQ_CSV_HEADER = ['question', 'answer'];

function csvToFaqItems(text: string): InductionFaqItem[] {
  const rows = parseTestCsv(text);
  if (rows.length === 0) return [];
  const dataRows = rows[0][0]?.toLowerCase() === 'question' ? rows.slice(1) : rows;
  return dataRows
    .map((row) => ({ question: row[0] ?? '', answer: row[1] ?? '' }))
    .filter((item) => item.question.trim().length > 0);
}

function faqItemsToCsv(items: InductionFaqItem[]): string {
  const lines = items.map((item) => [
    `"${item.question.replace(/"/g, '""')}"`,
    `"${item.answer.replace(/"/g, '""')}"`,
  ].join(','));
  return [FAQ_CSV_HEADER.join(','), ...lines].join('\n');
}

function sampleFaqCsv(): string {
  return [
    FAQ_CSV_HEADER.join(','),
    ['"What is RERA?"', '"Real Estate Regulatory Authority — the law governing real estate sales in India."'].join(','),
    ['"What is carpet area?"', '"The usable floor area inside a unit\'s walls, excluding common areas."'].join(','),
  ].join('\n');
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function IconGrip({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <circle cx="9" cy="5" r="1.5" /><circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
      <circle cx="9" cy="19" r="1.5" /><circle cx="15" cy="19" r="1.5" />
    </svg>
  );
}
function IconArrowUp({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
    </svg>
  );
}
function IconArrowDown({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
    </svg>
  );
}
function IconSpinner({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (<svg className={`animate-spin ${className}`} fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4z" /></svg>);
}

function SortableDayRow({
  id,
  children,
}: {
  id: string;
  children: (opts: { dragHandleProps: { attributes: ReturnType<typeof useSortable>['attributes']; listeners: ReturnType<typeof useSortable>['listeners'] }; isDragging: boolean }) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  return (
    <div ref={setNodeRef} style={style}>
      {children({ dragHandleProps: { attributes, listeners }, isDragging })}
    </div>
  );
}

function ReorderDaysModal({
  days,
  saving,
  onReorder,
  onClose,
}: {
  days: InductionDay[];
  saving: boolean;
  onReorder: (ordered: InductionDay[]) => void;
  onClose: () => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const ordered = [...days].sort((a, b) => a.display_order - b.display_order);
  const reorderLabels = dayLabels(ordered);

  function moveDay(dayId: string, direction: 'up' | 'down') {
    const index = ordered.findIndex((d) => d.id === dayId);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= ordered.length) return;
    onReorder(arrayMove(ordered, index, targetIndex));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIndex = ordered.findIndex((d) => d.id === active.id);
    const toIndex = ordered.findIndex((d) => d.id === over.id);
    if (fromIndex < 0 || toIndex < 0) return;
    onReorder(arrayMove(ordered, fromIndex, toIndex));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-10" role="dialog" aria-modal="true" aria-labelledby="reorder-days-title">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="reorder-days-title" className="text-lg font-semibold text-slate-800">Reorder Days</h2>
            <p className="text-sm text-slate-500">Drag a day, or use the arrows, to change the order employees go through them.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="max-h-[65vh] space-y-1.5 overflow-y-auto p-6">
          {ordered.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">No days yet.</p>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={ordered.map((d) => d.id)} strategy={verticalListSortingStrategy}>
                {ordered.map((day, i) => (
                  <SortableDayRow key={day.id} id={day.id}>
                    {({ dragHandleProps, isDragging }) => (
                      <div className={`flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 ${isDragging ? 'z-10 shadow-lg ring-1 ring-yellow-400/50' : ''}`}>
                        <button {...dragHandleProps.attributes} {...dragHandleProps.listeners} aria-label="Drag to reorder" title="Drag to reorder" disabled={saving} className="cursor-grab touch-none text-slate-400 transition hover:text-slate-600 active:cursor-grabbing disabled:opacity-40">
                          <IconGrip />
                        </button>
                        <div className="flex flex-col">
                          <button onClick={() => moveDay(day.id, 'up')} disabled={saving || i === 0} aria-label="Move up" className="text-slate-400 transition hover:text-yellow-600 disabled:opacity-30">
                            <IconArrowUp className="h-3 w-3" />
                          </button>
                          <button onClick={() => moveDay(day.id, 'down')} disabled={saving || i === ordered.length - 1} aria-label="Move down" className="text-slate-400 transition hover:text-yellow-600 disabled:opacity-30">
                            <IconArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">{withLabel(reorderLabels[i], day.title)}</p>
                        </div>
                      </div>
                    )}
                  </SortableDayRow>
                ))}
              </SortableContext>
            </DndContext>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50">Done</button>
        </div>
      </div>
    </div>
  );
}

function InductionManagement() {
  const user = getCurrentUser();
  const [days, setDays] = useState<InductionDay[]>([]);
  const [assignments, setAssignments] = useState<InductionAssignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [cloneTargets, setCloneTargets] = useState<Record<string, string>>({});
  const [cloningDayId, setCloningDayId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  // Days whose linked Course Module is behind (marked in the list), and the Day being copied to a Course
  const [staleDayIds, setStaleDayIds] = useState<Set<string>>(new Set());
  const [copyToCourseDay, setCopyToCourseDay] = useState<InductionDay | null>(null);
  const [copyAllOpen, setCopyAllOpen] = useState(false);
  const [previewAllOpen, setPreviewAllOpen] = useState(false);
  const [updatingCopies, setUpdatingCopies] = useState(false);

  // Brings every change made in these Days across to the Course Modules copied from them (adds and changes only; nothing is deleted over there)
  async function handleUpdateAllCopies() {
    setUpdatingCopies(true);
    try {
      let updated = 0;
      for (const d of days) {
        const links = await loadDayModuleLinks('day', d.id);
        for (const l of links) {
          if (!l.behind) continue;
          await syncDayModuleCopy('day', d.id, l.other_id);
          updated += 1;
        }
      }
      showToast(updated === 0 ? 'Every copied Module is already up to date.' : `Updated ${updated} Module${updated === 1 ? '' : 's'} from their Days.`);
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The update could not be done.');
    } finally {
      setUpdatingCopies(false);
    }
  }

  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  // bumped when a kept draft / older version is put back into the card editors (they reload their text only when their key changes)
  const [sectionEditorTick, setSectionEditorTick] = useState(0);
  const [sectionSavedTick, setSectionSavedTick] = useState(0);
  // Days the platform owner sent to this company and locked: they can be hidden (whole day or single cards), not edited or deleted.
  const { isLocked } = useLockedRoots();
  const dayLocked = !!editingDayId && editingDayId !== 'new' && isLocked('induction_day', editingDayId);
  const stopLocked = () => { window.alert(LOCKED_MESSAGE); };
  const [draft, setDraft] = useState<{ title: string; description: string; thumbnail_url: string | null; active: boolean; unlock_mode: InductionUnlockMode; label_mode: 'auto' | 'custom' | 'none'; label_text: string; standalone: boolean; locations: string[] | null }>({ title: '', description: '', thumbnail_url: null, active: true, unlock_mode: 'next_day', label_mode: 'auto', label_text: '', standalone: false, locations: null });
  const [savingDay, setSavingDay] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  // Picture of the card a section becomes on the employee's screen.
  const sectionThumbInputRef = useRef<HTMLInputElement>(null);
  // 'Preview' of a Day exactly as an employee sees it (nothing saved).
  const [previewDay, setPreviewDay] = useState<InductionDay | null>(null);
  const orderedDays = [...days].sort((a, b) => a.display_order - b.display_order);
  const previewIndex = previewDay ? orderedDays.findIndex((d) => d.id === previewDay.id) : -1;
  const orderedLabels = dayLabels(orderedDays);
  const nextPreviewIndex = previewIndex >= 0 && !isStandaloneDay(orderedDays[previewIndex]) ? nextInOrder(orderedDays, previewIndex) : -1;
  // the labels of the rows actually shown in the list (after the branch filter), in the same order
  const listLabels = dayLabels(orderedDays.filter((d) => branchFilter === 'all' || (branchFilter === 'generic' ? !d.branch_id : d.branch_id === branchFilter)));
  const previewModal = previewDay ? (
    <InductionDayPreview day={previewDay} dayLabel={orderedLabels[previewIndex] ?? ''} nextName={nextPreviewIndex >= 0 ? refName(orderedLabels[nextPreviewIndex], orderedDays[nextPreviewIndex].title) : undefined} nextDay={nextPreviewIndex >= 0 ? orderedDays[nextPreviewIndex] : undefined} onClose={() => setPreviewDay(null)} />
  ) : null;
  const [uploadingSectionThumb, setUploadingSectionThumb] = useState(false);

  const [sections, setSections] = useState<InductionDaySection[]>([]);
  // cards this company has hidden from its trainees
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [sectionDraft, setSectionDraft] = useState<{ section_type: InductionSectionType; title: string; page_content: string; assessment_id: string | null; faq_items: InductionFaqItem[]; config: InductionCardConfig; requirement: InductionRequirement; project_ids: string[] | null; thumbnail_url: string | null; locations: string[] | null; watermark_enabled: boolean; watermark_text: string | null; watermark_orientation: 'horizontal' | 'vertical' | 'diagonal'; watermark_opacity: number; no_copy: boolean } | null>(null);
  const [isOperator, setIsOperator] = useState(false);
  const [company, setCompany] = useState<Company | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [responsesFor, setResponsesFor] = useState<InductionDaySection | null>(null);
  const [savingSection, setSavingSection] = useState(false);
  // A reading (page) card can carry its own test and FAQ instead of needing separate cards.
  const [attachTestOn, setAttachTestOn] = useState(false);
  const [attachFaqOn, setAttachFaqOn] = useState(false);

  // Induction's own dedicated Test builder — each Test section auto-creates
  // its own private assessment+questions (never picked from the shared,
  // company-wide Assessment pool), same pattern as Real Estate Project
  // Test sections. Plus CSV bulk import/export for questions.
  const DEFAULT_TEST_SETTINGS = { passing_percentage: 70, duration_minutes: 15, shuffle_questions: true, shuffle_options: true, must_pass: false };
  const [testSettingsDraft, setTestSettingsDraft] = useState(DEFAULT_TEST_SETTINGS);
  const [testQuestions, setTestQuestions] = useState<Question[]>([]);
  const [testQuestionOptions, setTestQuestionOptions] = useState<Record<string, { option_text: string; is_correct: boolean }[]>>({});
  const [importingCsv, setImportingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const faqCsvInputRef = useRef<HTMLInputElement>(null);

  const [pickEmployeeId, setPickEmployeeId] = useState('');
  const [assigning, setAssigning] = useState(false);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(''), 2400);
  }

  function fetchAll() {
    setLoading(true);
    Promise.all([loadDays(), loadAssignments(), employeeService.getAll(), branchService.getAll(), loadCompany(), loadStaleDayModuleCopies()])
      .then(([d, a, e, br, co, stale]) => { setDays(d); setAssignments(a); setEmployees(e); setBranches(br); setCompany(co); setIsOperator(co?.is_platform_operator ?? false); setStaleDayIds(stale.days); })
      .catch((err: unknown) => showToast(err instanceof Error ? err.message : 'Failed to load.'))
      .finally(() => setLoading(false));
  }

  function branchName(id: string | null): string {
    if (!id) return 'Shared (all branches)';
    return branches.find((b) => b.id === id)?.branch_name ?? 'Unknown branch';
  }

  async function handleCloneDay(dayId: string) {
    const targetBranchId = cloneTargets[dayId];
    if (!targetBranchId || !user?.companyId) return;
    setCloningDayId(dayId);
    try {
      await cloneDayToBranch(dayId, targetBranchId, user.companyId);
      showToast(`Cloned to ${branchName(targetBranchId)} — edit the copy to customize it.`);
      setCloneTargets((prev) => ({ ...prev, [dayId]: '' }));
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clone.');
    } finally {
      setCloningDayId(null);
    }
  }

  useEffect(() => { fetchAll(); }, []);

  async function toggleCardHidden(sectionId: string) {
    if (!user?.companyId) return;
    const next = !hiddenIds.has(sectionId);
    setHiddenIds((prev) => { const s = new Set(prev); if (next) s.add(sectionId); else s.delete(sectionId); return s; });
    try {
      await setSectionHidden(user.companyId, sectionId, next);
      showToast(next ? 'Hidden — trainees will not see this topic.' : 'Visible to trainees again.');
    } catch (err) {
      setHiddenIds((prev) => { const s = new Set(prev); if (next) s.delete(sectionId); else s.add(sectionId); return s; });
      showToast(err instanceof Error ? err.message : 'Could not change this.');
    }
  }

  async function toggleDayHidden(day: InductionDay) {
    try {
      await editDay(day.id, { active: !day.active });
      fetchAll();
      showToast(day.active ? 'Day hidden — trainees will not see it.' : 'Day is visible to trainees again.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change this.');
    }
  }

  function fetchSections(dayId: string) {
    loadHiddenSectionIds().then(setHiddenIds);
    loadSectionsForDay(dayId)
      .then(setSections)
      .catch((err: unknown) => showToast(err instanceof Error ? err.message : 'Failed to load sections.'));
  }

  /** One click for the whole program: every day opens the same way. */
  async function handleSetAllUnlock(mode: InductionUnlockMode) {
    const label = UNLOCK_CHOICES.find((c) => c.value === mode)?.title ?? mode;
    const target = days.filter((d) => !isStandaloneDay(d)); // a standalone part (no label) is always open, leave it alone
    if (!confirm(`Set all ${target.length} days (not the ones without a label) to: "${label}"?`)) return;
    try {
      await Promise.all(target.map((d) => editDay(d.id, { unlock_mode: mode })));
      showToast('All days updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update the days.');
    }
    fetchAll();
  }

  async function handleReorderDays(ordered: InductionDay[]) {
    setReordering(true);
    setDays(ordered);
    try {
      await reorderDays(ordered);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reorder days.');
      fetchAll();
    } finally {
      setReordering(false);
    }
  }

  function startNewDay() {
    setEditingDayId('new');
    setDraft({ title: '', description: '', thumbnail_url: null, active: true, unlock_mode: 'next_day', label_mode: 'auto', label_text: '', standalone: false, locations: null });
    setSections([]);
  }

  function startEditDay(day: InductionDay) {
    setEditingDayId(day.id);
    setDraft({ title: day.title, description: day.description, thumbnail_url: day.thumbnail_url, active: day.active, unlock_mode: day.unlock_mode ?? 'next_day', label_mode: day.day_label == null ? 'auto' : day.day_label === '' ? 'none' : 'custom', label_text: day.day_label ?? '', standalone: day.standalone === true, locations: day.locations && day.locations.length > 0 ? day.locations : null });
    fetchSections(day.id);
  }

  function handleThumbnailFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    // fitted to the card shape and compressed on the spot - never uploads the raw picked file as-is
    void fitCardImage(file).then(handleThumbnailEdited);
  }

  // A picture chosen for something that is ALREADY saved is stored at once - there is no second "Save" to forget
  // (a picture that only sat in the editor never reached the employees). A brand-new day / card keeps it until its first Save.
  async function persistDayPicture(url: string | null) {
    if (!editingDayId || editingDayId === 'new') return;
    try { await editDay(editingDayId, { thumbnail_url: url }); fetchAll(); showToast(url ? 'Picture saved.' : 'Picture removed.'); }
    catch (err) { showToast(err instanceof Error ? err.message : 'The picture could not be saved - press Save Day.'); }
  }
  async function persistSectionPicture(url: string | null) {
    if (!editingSectionId || editingSectionId === 'new' || !editingDayId || editingDayId === 'new') return;
    try { await editSection(editingSectionId, { thumbnail_url: url }); fetchSections(editingDayId); showToast(url ? 'Picture saved.' : 'Picture removed.'); }
    catch (err) { showToast(err instanceof Error ? err.message : 'The picture could not be saved - press Save Section.'); }
  }

  async function handleThumbnailEdited(file: File) {
    setUploadingThumb(true);
    try {
      const url = await uploadInlineImage(file);
      setDraft((d) => ({ ...d, thumbnail_url: url }));
      await persistDayPicture(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload thumbnail.');
    } finally {
      setUploadingThumb(false);
    }
  }

  async function handleSectionThumbnailEdited(file: File) {
    setUploadingSectionThumb(true);
    try {
      const url = await uploadInlineImage(file);
      setSectionDraft((d) => (d ? { ...d, thumbnail_url: url } : d));
      await persistSectionPicture(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload the picture.');
    } finally {
      setUploadingSectionThumb(false);
    }
  }

  /** Nothing ticked = no limit (stored as null). */
  function cleanLocations(l: string[] | null): string[] | null {
    return l && l.length > 0 ? l : null;
  }

  /** What gets stored: null = automatic ("Day 1"…), '' = no label, otherwise the typed text. */
  function draftDayLabel(): string | null {
    if (draft.label_mode === 'auto') return null;
    if (draft.label_mode === 'none') return '';
    return draft.label_text.trim();
  }

  /** Leaving the Day editor: the linked Course Modules that are set to follow this Day are brought up to date first. */
  async function closeDayEditor() {
    const id = editingDayId;
    if (id && id !== 'new' && !dayLocked) {
      try {
        const n = await syncDayModuleCopiesAuto('day', id);
        if (n > 0) showToast(n === 1 ? 'The linked Course Module was updated too.' : `${n} linked Course Modules were updated too.`);
      } catch (err) {
        showToast(`The linked Course Module could not be updated: ${err instanceof Error ? err.message : 'unknown problem'}`);
      }
    }
    setEditingDayId(null);
    setSectionDraft(null);
    setEditingSectionId(null);
    fetchAll();
  }

  async function handleSaveDay() {
    if (dayLocked) { stopLocked(); return; }
    if (!user?.companyId) return;
    setSavingDay(true);
    try {
      if (editingDayId === 'new') {
        const created = await saveDay({ company_id: user.companyId, title: draft.title, description: draft.description, thumbnail_url: draft.thumbnail_url, display_order: days.length, active: draft.active, unlock_mode: draft.standalone ? 'anytime' : draft.unlock_mode, day_label: draftDayLabel(), standalone: draft.standalone, locations: isOperator ? cleanLocations(draft.locations) : null, branch_id: null, source_id: null });
        showToast('Day added.');
        setEditingDayId(created.id);
        fetchSections(created.id);
      } else if (editingDayId) {
        await editDay(editingDayId, { title: draft.title, description: draft.description, thumbnail_url: draft.thumbnail_url, active: draft.active, unlock_mode: draft.standalone ? 'anytime' : draft.unlock_mode, day_label: draftDayLabel(), standalone: draft.standalone, ...(isOperator ? { locations: cleanLocations(draft.locations) } : {}) });
        showToast('Day saved.');
      }
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save day.');
    } finally {
      setSavingDay(false);
    }
  }

  async function handleDeleteDay(id: string) {
    if (isLocked('induction_day', id)) { stopLocked(); return; }
    if (!window.confirm('Delete this day with all its cards? Projects that live inside its “Focused projects” cards are deleted with them (your main Projects section is not affected). This cannot be undone.')) return;
    try {
      await removeDay(id);
      showToast('Day deleted.');
      if (editingDayId === id) setEditingDayId(null);
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete day.');
    }
  }

  /** Reload just the questions (keeps whatever is typed in the test settings). */
  async function reloadTestQuestions(assessmentId: string) {
    try {
      const { questions: qs, optionsByQuestion } = await loadQuestionsWithOptions(assessmentId);
      setTestQuestionOptions(optionsByQuestion);
      setTestQuestions(qs);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load questions.');
    }
  }

  async function fetchTestData(assessmentId: string) {
    try {
      const [allAssessments, loaded] = await Promise.all([loadAssessments(), loadQuestionsWithOptions(assessmentId)]);
      const a = allAssessments.find((x) => x.id === assessmentId);
      if (a) {
        setTestSettingsDraft({
          passing_percentage: a.passing_percentage,
          duration_minutes: a.duration_minutes,
          shuffle_questions: a.shuffle_questions,
          shuffle_options: a.shuffle_options,
          must_pass: a.must_pass ?? false,
        });
      }
      setTestQuestions(loaded.questions);
      setTestQuestionOptions(loaded.optionsByQuestion);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load test.');
    }
  }

  function resetTestState() {
    setAttachTestOn(false);
    setAttachFaqOn(false);
    setTestSettingsDraft(DEFAULT_TEST_SETTINGS);
    setTestQuestions([]);
    setTestQuestionOptions({});
  }

  function startNewSection() {
    if (dayLocked) { stopLocked(); return; }
    setEditingSectionId('new');
    const defaults = company ? protectionPatchFromCompany(company) : { watermark_enabled: false, watermark_text: '', watermark_orientation: DEFAULT_WATERMARK.orientation, watermark_opacity: DEFAULT_WATERMARK.opacity, no_copy: false };
    setSectionDraft({ section_type: 'page', title: '', page_content: '', assessment_id: null, faq_items: [], config: {}, requirement: 'open', project_ids: null, thumbnail_url: null, locations: null, ...defaults });
    resetTestState();
  }

  /** One click: a feedback card already holding the standard "after training" questions (all editable). */
  function startNewFeedbackSection() {
    if (dayLocked) { stopLocked(); return; }
    setEditingSectionId('new');
    const defaults = company ? protectionPatchFromCompany(company) : { watermark_enabled: false, watermark_text: '', watermark_orientation: DEFAULT_WATERMARK.orientation, watermark_opacity: DEFAULT_WATERMARK.opacity, no_copy: false };
    setSectionDraft({
      section_type: 'feedback', title: 'Training feedback', page_content: '', assessment_id: null, faq_items: [],
      config: { intro: 'Your honest feedback helps us make this training better.', thanks: 'Thank you for your feedback!', questions: standardFeedbackQuestions().map((q) => ({ ...q, id: newQuestionId() })) },
      requirement: 'complete', project_ids: null, thumbnail_url: null, locations: null, ...defaults,
    });
    resetTestState();
  }

  // Content-protection fields save immediately as they're toggled (no need
  // to also hit "Save Section") — only for a section that already exists,
  // since a brand-new draft has no row to update yet.
  function persistProtectionIfExisting(patch: ContentProtectionPatch) {
    if (editingSectionId && editingSectionId !== 'new') {
      editSection(editingSectionId, patch).catch((err: unknown) => showToast(err instanceof Error ? err.message : 'Failed to save protection settings.'));
    }
  }

  function startEditSection(s: InductionDaySection) {
    if (dayLocked) { stopLocked(); return; }
    setEditingSectionId(s.id);
    setSectionDraft({
      section_type: s.section_type, title: s.title, page_content: s.page_content, assessment_id: s.assessment_id, faq_items: s.faq_items, config: s.config ?? {}, requirement: s.requirement ?? 'open', project_ids: s.project_ids, thumbnail_url: s.thumbnail_url, locations: s.locations && s.locations.length > 0 ? s.locations : null,
      watermark_enabled: s.watermark_enabled, watermark_text: s.watermark_text, watermark_orientation: s.watermark_orientation, watermark_opacity: s.watermark_opacity, no_copy: s.no_copy,
    });
    resetTestState();
    if (s.section_type === 'page') {
      setAttachTestOn(!!s.assessment_id);
      setAttachFaqOn((s.faq_items ?? []).length > 0);
    }
    if ((s.section_type === 'test' || s.section_type === 'page') && s.assessment_id) {
      fetchTestData(s.assessment_id);
    }
  }

  async function handleImportFaqCsv(file: File) {
    try {
      const text = await file.text();
      const items = csvToFaqItems(text);
      if (items.length === 0) {
        showToast('No valid rows found in that CSV.');
        return;
      }
      setSectionDraft((d) => (d ? { ...d, faq_items: [...d.faq_items, ...items] } : d));
      showToast(`Added ${items.length} question(s) — click Save Section to store them.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import CSV.');
    }
  }
  function handleExportFaqCsv() {
    if (!sectionDraft || sectionDraft.faq_items.length === 0) return;
    downloadTextFile(faqItemsToCsv(sectionDraft.faq_items), `${sectionDraft.title || 'induction-faq'}.csv`, 'text/csv');
  }
  function handleDownloadFaqSampleCsv() {
    downloadTextFile(sampleFaqCsv(), 'induction-faq-sample.csv', 'text/csv');
  }

  /** The card's projects changed (added / deleted in "Manage projects"): remember them on the card right away. */
  async function handleCardProjectsChanged(ids: string[]) {
    setSectionDraft((d) => (d ? { ...d, project_ids: ids } : d));
    if (editingSectionId && editingSectionId !== 'new') {
      try { await editSection(editingSectionId, { project_ids: ids }); } catch (err) { showToast(err instanceof Error ? err.message : 'Could not update the card.'); }
    }
  }

  // Only the card kinds that use settings keep them; a test is always "must be opened" (its own rules apply).
  const configKinds = new Set(['acknowledge', 'feedback', 'task', 'contact']);
  function configToSave() {
    if (sectionDraft && sectionDraft.section_type === 'page') {
      const out: InductionCardConfig = {};
      if (attachTestOn) out.test_required = sectionDraft.config.test_required !== false;
      const parts = cleanParts(sectionDraft.config.parts);
      if (parts.length > 0) out.parts = parts;
      return out;
    }
    if (!sectionDraft || !configKinds.has(sectionDraft.section_type)) return {};
    const c = { ...sectionDraft.config };
    if (c.questions) c.questions = c.questions.filter((q) => q.label.trim() !== '').map((q) => (q.type === 'choice' ? { ...q, options: (q.options ?? []).map((o) => o.trim()).filter(Boolean) } : q));
    return c;
  }
  function requirementToSave() {
    if (!sectionDraft || sectionDraft.section_type === 'test') return 'open' as const;
    return sectionDraft.requirement === 'complete' && !COMPLETABLE_TYPES.has(sectionDraft.section_type) ? ('open' as const) : sectionDraft.requirement;
  }

  /** Cancel: the person chose to throw this card's editing away, so the kept draft goes too. */
  function cancelSectionEdit() {
    void deleteDraft('induction_section', editingSectionId && editingSectionId !== 'new' ? editingSectionId : `new:${editingDayId}`);
    setEditingSectionId(null);
    setSectionDraft(null);
  }

  async function handleSaveSection() {
    if (!sectionDraft || !editingDayId || editingDayId === 'new' || !user?.companyId) return;
    setSavingSection(true);
    try {
      const protection = {
        watermark_enabled: sectionDraft.watermark_enabled, watermark_text: sectionDraft.watermark_text,
        watermark_orientation: sectionDraft.watermark_orientation, watermark_opacity: sectionDraft.watermark_opacity,
        no_copy: sectionDraft.no_copy,
      };
      let assessmentId = sectionDraft.assessment_id;
      const isPage = sectionDraft.section_type === 'page';
      const wantsTest = sectionDraft.section_type === 'test' || (isPage && attachTestOn);
      const originalCard = editingSectionId && editingSectionId !== 'new' ? sections.find((x) => x.id === editingSectionId) : undefined;
      // the test was taken off a reading card: it goes away together with its questions (after the card is saved without it)
      const assessmentToDrop = isPage && !attachTestOn && originalCard?.section_type === 'page' && originalCard.assessment_id ? originalCard.assessment_id : null;
      if (assessmentToDrop) assessmentId = null;
      const faqToSave = isPage && !attachFaqOn ? [] : sectionDraft.faq_items;
      const testWasMissing = wantsTest && !assessmentId;
      if (wantsTest) {
        if (!sectionDraft.title.trim()) throw new Error(isPage ? 'Give this section a title first.' : 'Give the test a subject line first.');
        // Every Induction Test gets its own private assessment — auto-created
        // here, never picked from the shared company-wide Assessment pool —
        // so it can't be edited/deleted from Admin → Assessments by mistake.
        // Title is prefixed so every Induction Day's test groups together in
        // Assessment Results as practice tests, distinct from the final exam
        // (that one's run in Live Quiz) — each Day still keeps its OWN
        // assessment underneath, so per-Day pass-gating is unaffected.
        const testTitle = `Induction Practice Test — ${sectionDraft.title}`;
        const settingsPayload = {
          assessment_title: testTitle,
          description: testTitle,
          passing_percentage: testSettingsDraft.passing_percentage,
          duration_minutes: testSettingsDraft.duration_minutes,
          shuffle_questions: testSettingsDraft.shuffle_questions,
          shuffle_options: testSettingsDraft.shuffle_options,
          must_pass: testSettingsDraft.must_pass,
        };
        if (assessmentId) {
          await saveAssessmentSettings(assessmentId, settingsPayload);
        } else {
          const created = await createAssessmentSvc({
            ...defaultAssessmentForm,
            lesson_id: null,
            company_id: user.companyId,
            assessment_code: `induction-test-${Date.now().toString(36)}`,
            assessment_type: 'quiz',
            auto_submit: true,
            ...settingsPayload,
          });
          assessmentId = created.id;
        }
      }
      let savedId = editingSectionId;
      if (editingSectionId === 'new') {
        const created = await saveSection({
          company_id: user.companyId, day_id: editingDayId,
          section_type: sectionDraft.section_type, title: sectionDraft.title,
          page_content: sectionDraft.page_content, assessment_id: assessmentId,
          faq_items: faqToSave, config: configToSave(), requirement: requirementToSave(), project_ids: sectionDraft.section_type === 'projects' ? sectionDraft.project_ids : null, thumbnail_url: sectionDraft.thumbnail_url, locations: isOperator ? cleanLocations(sectionDraft.locations) : null,
          display_order: sections.length,
          ...protection,
        });
        savedId = created.id;
      } else if (editingSectionId) {
        await editSection(editingSectionId, {
          section_type: sectionDraft.section_type, title: sectionDraft.title,
          page_content: sectionDraft.page_content, assessment_id: assessmentId,
          faq_items: faqToSave, config: configToSave(), requirement: requirementToSave(), project_ids: sectionDraft.section_type === 'projects' ? sectionDraft.project_ids : null, thumbnail_url: sectionDraft.thumbnail_url, ...(isOperator ? { locations: cleanLocations(sectionDraft.locations) } : {}),
          ...protection,
        });
      }

      // A Test section stays open right after saving — settings alone create
      // an (empty) assessment, so closing here would force the admin to
      // re-open the section just to see the "Add Question" / CSV upload UI.
      if (assessmentToDrop) { try { await removeAssessmentSvc(assessmentToDrop); } catch { /* best-effort cleanup */ } }
      if ((sectionDraft.section_type === 'test' || sectionDraft.section_type === 'projects' || (isPage && testWasMissing)) && savedId) {
        setEditingSectionId(savedId);
        setSectionDraft((d) => (d ? { ...d, assessment_id: assessmentId } : d));
        showToast(sectionDraft.section_type === 'projects' ? 'Card saved — now add its projects below.' : 'Test settings saved — now add your questions below.');
      } else {
        setEditingSectionId(null);
        setSectionDraft(null);
        showToast('Section saved.');
      }
      if (savedId) {
        if (editingSectionId === 'new') await deleteDraft('induction_section', `new:${editingDayId}`);
        await recordSaved('induction_section', savedId, sectionDraft);
        setSectionSavedTick((n) => n + 1);
      }
      fetchSections(editingDayId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save section.');
    } finally {
      setSavingSection(false);
    }
  }

  async function handleMoveSection(id: string, direction: 'up' | 'down') {
    const index = sections.findIndex((s) => s.id === id);
    const swapWith = direction === 'up' ? index - 1 : index + 1;
    if (index === -1 || swapWith < 0 || swapWith >= sections.length) return;

    const reordered = [...sections];
    [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
    setSections(reordered);

    try {
      await reorderSections(reordered.map((s) => s.id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reorder sections.');
      if (editingDayId && editingDayId !== 'new') fetchSections(editingDayId);
    }
  }

  /** An old separate Test / FAQ card becomes part of the reading card right above it (its questions are kept). */
  async function handleMergeIntoAbove(index: number) {
    if (dayLocked) { stopLocked(); return; }
    if (!editingDayId || editingDayId === 'new') return;
    const s = sections[index];
    const above = sections[index - 1];
    if (!s || !above || above.section_type !== 'page') { showToast('Put this card right below the reading card it belongs to first (use the arrows).'); return; }
    if (s.section_type === 'test') {
      if (above.assessment_id) { showToast('The reading card above already has a test.'); return; }
      if (!s.assessment_id) { showToast('This test has no questions yet.'); return; }
    }
    const what = s.section_type === 'test' ? 'test' : 'FAQ';
    if (!window.confirm(`Move this ${what} into "${above.title}"? The employee will then see it inside that card, and this separate card goes away. Questions and answers are kept.`)) return;
    try {
      if (s.section_type === 'test') {
        await editSection(above.id, { assessment_id: s.assessment_id, config: { ...(above.config ?? {}), test_required: true } });
      } else {
        await editSection(above.id, { faq_items: [...(above.faq_items ?? []), ...(s.faq_items ?? [])] });
      }
      await removeSection(s.id); // only the card goes; its test now belongs to the card above
      fetchSections(editingDayId);
      showToast(`The ${what} is now part of "${above.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not move it.');
    }
  }

  async function handleDeleteSection(id: string) {
    if (dayLocked) { stopLocked(); return; }
    if (!editingDayId || editingDayId === 'new') return;
    const target = sections.find((x) => x.id === id);
    const message = target?.section_type === 'projects'
      ? 'Delete this card? The projects inside it belong only to this card and are deleted with it. Your main Projects section is not affected. This cannot be undone.'
      : 'Delete this card? This cannot be undone.';
    if (!window.confirm(message)) return;
    try {
      const s = target;
      await removeSection(id);
      if ((s?.section_type === 'test' || s?.section_type === 'page') && s.assessment_id) {
        try { await removeAssessmentSvc(s.assessment_id); } catch { /* best-effort cleanup */ }
      }
      fetchSections(editingDayId);
      showToast('Section deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete section.');
    }
  }

  async function handleImportCsv(file: File) {
    const assessmentId = sectionDraft?.assessment_id;
    if (!assessmentId) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const forms = csvToTestQuestionForms(text, assessmentId, testQuestions.length + 1);
      if (forms.length === 0) {
        showToast('No valid rows found in that CSV.');
        return;
      }
      await createQuestionsBulk(forms);
      await fetchTestData(assessmentId);
      showToast(`Imported ${forms.length} question(s).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import CSV.');
    } finally {
      setImportingCsv(false);
    }
  }

  function handleExportCsv() {
    if (testQuestions.length === 0) return;
    downloadTextFile(testQuestionsToCsv(testQuestions, testQuestionOptions), `${sectionDraft?.title || 'induction-test'}-questions.csv`, 'text/csv');
  }

  function handleDownloadSampleCsv() {
    downloadTextFile(sampleTestCsv(), 'induction-test-sample.csv', 'text/csv');
  }

  const unassignedEmployees = employees.filter((e) => !assignments.some((a) => a.employee_id === e.id && a.status === 'active'));

  async function handleAssign() {
    if (!pickEmployeeId || !user?.companyId) return;
    setAssigning(true);
    try {
      await assignEmployee(user.companyId, pickEmployeeId);
      setPickEmployeeId('');
      showToast('Employee assigned to Induction.');
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to assign.');
    } finally {
      setAssigning(false);
    }
  }

  async function handleMarkComplete(id: string) {
    try {
      await markAssignmentComplete(id);
      showToast('Marked complete — Induction tab will disappear for them.');
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update.');
    }
  }

  async function handleReactivate(id: string) {
    try {
      await reactivateAssignment(id);
      showToast('Reactivated.');
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update.');
    }
  }

  async function handleRemoveAssignment(id: string) {
    try {
      await removeAssignment(id);
      showToast('Removed.');
      fetchAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove.');
    }
  }

  function employeeName(id: string): string {
    const e = employees.find((x) => x.id === id);
    return e ? `${e.first_name} ${e.last_name}`.trim() : 'Unknown employee';
  }

  if (loading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;

  if (editingDayId) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => void closeDayEditor()} className="text-sm font-semibold text-indigo-600 hover:underline">
            ← Back to Days
          </button>
          {editingDayId !== 'new' && (() => { const current = days.find((d) => d.id === editingDayId); return current ? (
            <button onClick={() => setPreviewDay(current)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100">👁 Preview as employee</button>
          ) : null; })()}
        </div>
        {previewModal}
        {dayLocked && <LockedNotice what="day" kind="induction_day" id={editingDayId ?? undefined} title={days.find((x) => x.id === editingDayId)?.title} />}

        {editingDayId !== 'new' && <DayModuleLinksBar kind="day" id={editingDayId} refreshKey={toast} onToast={showToast} onSynced={fetchAll} />}

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-slate-900">{editingDayId === 'new' ? 'New Day' : 'Edit Day'}</h2>
          <fieldset disabled={dayLocked} className="m-0 min-w-0 space-y-4 border-0 p-0">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Title</label>
              <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} placeholder="e.g. Company Overview & Culture" className={INPUT_CLS} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Description (optional)</label>
              <textarea value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} rows={2} className={INPUT_CLS} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Thumbnail — shown on this Day's card</label>
              <div className="flex items-center gap-3">
                {draft.thumbnail_url && <img src={draft.thumbnail_url} alt="" className="h-14 w-14 rounded-xl object-cover" />}
                <input ref={thumbInputRef} type="file" accept="image/*" onChange={handleThumbnailFileChange} className="hidden" />
                <button
                  type="button"
                  onClick={() => thumbInputRef.current?.click()}
                  disabled={uploadingThumb}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {uploadingThumb ? <IconSpinner /> : null}
                  {uploadingThumb ? 'Uploading…' : draft.thumbnail_url ? 'Replace Image' : 'Upload Image'}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Label shown before the title (optional) — this day only</label>
              <div className="flex flex-wrap items-center gap-2">
                {([['auto', 'Automatic (Day 1, Day 2…)'], ['custom', 'My own text'], ['none', 'No label']] as const).map(([mode, text]) => (
                  <label key={mode} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${draft.label_mode === mode ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <input type="radio" name="day-label-mode" checked={draft.label_mode === mode} onChange={() => setDraft((d) => ({ ...d, label_mode: mode }))} />
                    {text}
                  </label>
                ))}
                {draft.label_mode === 'custom' && (
                  <input value={draft.label_text} onChange={(e) => setDraft((d) => ({ ...d, label_text: e.target.value }))} placeholder="e.g. Day 0, Week 1, Orientation" className={`${INPUT_CLS} w-56`} />
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                "No label" only hides the label (use it when the title already says "Day 2 - …"). If this is not a day at all, tick "Standalone" below.
              </p>
            </div>
            <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${draft.standalone ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'}`}>
              <input type="checkbox" className="mt-1" checked={draft.standalone} onChange={(e) => setDraft((d) => ({ ...d, standalone: e.target.checked }))} />
              <span>
                <span className="block font-semibold text-slate-800">Standalone — this is not one of the days</span>
                <span className="block text-xs text-slate-500">For a company overview or a welcome video: always open, nothing needed before it, and it does not hold the next day back. The other days keep their own Day 1, Day 2… order.</span>
              </span>
            </label>
            {draft.standalone ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <p className="font-semibold">Always open</p>
                <p className="text-xs">Employees can open this any time. The days around it keep their own order and rules.</p>
              </div>
            ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">When can an employee open this day? — this day only</label>
              <div className="space-y-2">
                {UNLOCK_CHOICES.map((c) => (
                  <label key={c.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${draft.unlock_mode === c.value ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <input type="radio" className="mt-1" name="unlock-mode" checked={draft.unlock_mode === c.value} onChange={() => setDraft((d) => ({ ...d, unlock_mode: c.value }))} />
                    <span>
                      <span className="block font-semibold text-slate-800">{c.title}</span>
                      <span className="block text-xs text-slate-500">{c.help}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            )}
            {isOperator && <LocationPicker value={draft.locations} onChange={(next) => setDraft((d) => ({ ...d, locations: next }))} subject="day" />}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))} />
              Active (visible to employees)
            </label>
          </fieldset>

          {editingDayId !== 'new' && (
            <div className="mt-6">
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Sections — add a Page, a Test, or an FAQ, in the order employees go through them
              </label>
              <div className="mb-3 space-y-2">
                {sections.length === 0 && <p className="text-xs text-slate-400">No sections yet — add one below.</p>}
                {sections.map((s, i) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-slate-100 p-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                      <div className="flex flex-col gap-0.5">
                        <button
                          onClick={() => handleMoveSection(s.id, 'up')}
                          disabled={i === 0}
                          aria-label="Move up"
                          className="flex h-5 w-5 items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          onClick={() => handleMoveSection(s.id, 'down')}
                          disabled={i === sections.length - 1}
                          aria-label="Move down"
                          className="flex h-5 w-5 items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          ↓
                        </button>
                      </div>
                      {s.thumbnail_url ? <img src={s.thumbnail_url} alt="" className="h-9 w-9 flex-shrink-0 rounded-lg object-cover" /> : <div className="h-9 w-9 flex-shrink-0 rounded-lg bg-slate-100" />}
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        s.section_type === 'test' ? 'bg-amber-50 text-amber-700' : s.section_type === 'faq' ? 'bg-violet-50 text-violet-700' : s.section_type === 'projects' ? 'bg-emerald-50 text-emerald-700' : s.section_type === 'feedback' ? 'bg-pink-50 text-pink-700' : s.section_type === 'task' ? 'bg-sky-50 text-sky-700' : s.section_type === 'acknowledge' ? 'bg-teal-50 text-teal-700' : s.section_type === 'contact' ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {({ test: 'Test', faq: 'FAQ', projects: 'Projects', feedback: 'Feedback', task: 'Task', acknowledge: 'Read & agree', contact: 'Buddy' } as Record<string, string>)[s.section_type] ?? 'Page'}
                        {s.requirement === 'none' && s.section_type !== 'test' && <span className="ml-1 font-normal opacity-70">· optional</span>}
                      </span>
                      <p className={`text-sm font-semibold ${hiddenIds.has(s.id) ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{s.title}</p>
                      {hiddenIds.has(s.id) && <span className="inline-flex items-center rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">🙈 Hidden from trainees</span>}
                      {s.section_type === 'page' && (s.faq_items ?? []).length > 0 && <span className="inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">+ FAQ</span>}
                      {s.section_type === 'page' && s.assessment_id && <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">+ Test{s.config?.test_required === false ? ' (optional)' : ''}</span>}
                      {s.locations && s.locations.length > 0 && <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">📍 {s.locations.map(locationLabel).join(', ')}</span>}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => void toggleCardHidden(s.id)} title="Hide this topic from trainees (for example if your company's training is shorter)" className={`rounded-full px-2.5 py-0.5 text-xs font-bold transition ${hiddenIds.has(s.id) ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                        {hiddenIds.has(s.id) ? '👁 Show' : '🙈 Hide'}
                      </button>
                      {isFormCard(s) && <button onClick={() => setResponsesFor(s)} className="text-xs font-semibold text-emerald-700 hover:underline">Responses</button>}
                      {(s.section_type === 'test' || s.section_type === 'faq') && i > 0 && sections[i - 1].section_type === 'page' && (
                        <button onClick={() => void handleMergeIntoAbove(i)} className="text-xs font-semibold text-amber-700 hover:underline">↑ Move into the card above</button>
                      )}
                      <button onClick={() => startEditSection(s)} className="text-xs font-semibold text-indigo-600 hover:underline">Edit</button>
                      <button onClick={() => handleDeleteSection(s.id)} className="text-xs font-semibold text-red-500 hover:underline">Delete</button>
                    </div>
                  </div>
                ))}
              </div>

              {responsesFor && user?.id && <InductionResponsesModal section={responsesFor} reviewerId={user.id} onClose={() => setResponsesFor(null)} />}

              {sectionDraft ? (
                <div className="rounded-xl border border-slate-200 p-4">
                  {!dayLocked && (
                    <div className="mb-3">
                      <DraftSafety kind="induction_section" itemKey={editingSectionId && editingSectionId !== 'new' ? editingSectionId : `new:${editingDayId}`} snapshot={sectionDraft} savedTick={sectionSavedTick}
                        onRestore={(snap: typeof sectionDraft) => {
                          setSectionDraft((cur) => (cur ? { ...snap, section_type: cur.section_type, assessment_id: cur.assessment_id, project_ids: cur.project_ids } : snap));
                          setAttachFaqOn((snap.faq_items ?? []).length > 0);
                          setSectionEditorTick((n) => n + 1);
                        }} />
                    </div>
                  )}
                  <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-500">Title</label>
                      <input value={sectionDraft.title} onChange={(e) => setSectionDraft((d) => d && { ...d, title: e.target.value })} className={INPUT_CLS} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-500">Type</label>
                      <select value={sectionDraft.section_type} onChange={(e) => setSectionDraft((d) => { if (!d) return d; const t = e.target.value as InductionSectionType; return { ...d, section_type: t, requirement: COMPLETABLE_TYPES.has(t) ? 'complete' : 'open' }; })} className={INPUT_CLS}>
                        <option value="page">Page (training material)</option>
                        <option value="test">Test</option>
                        <option value="faq">FAQ</option>
                        <option value="projects">Focused projects</option>
                        <option value="acknowledge">Read &amp; agree (acknowledgment)</option>
                        <option value="feedback">Feedback form</option>
                        <option value="task">Practice task (employee submits)</option>
                        <option value="contact">Your buddy / contact</option>
                      </select>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="mb-1 block text-xs font-semibold text-slate-500">Card picture — what the employee sees on this section's card</label>
                    <div className="flex items-center gap-3">
                      {sectionDraft.thumbnail_url && <img src={sectionDraft.thumbnail_url} alt="" className="h-14 w-24 rounded-xl object-cover" />}
                      <input ref={sectionThumbInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void fitCardImage(file).then(handleSectionThumbnailEdited); }} />
                      <button type="button" onClick={() => sectionThumbInputRef.current?.click()} disabled={uploadingSectionThumb} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {uploadingSectionThumb ? 'Uploading…' : sectionDraft.thumbnail_url ? 'Replace picture' : 'Add picture'}
                      </button>
                      {sectionDraft.thumbnail_url && <button type="button" onClick={() => { setSectionDraft((d) => (d ? { ...d, thumbnail_url: null } : d)); void persistSectionPicture(null); }} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>}
                      {!sectionDraft.thumbnail_url && <span className="text-xs text-slate-400">Optional — a colourful card is drawn if you skip it.</span>}
                    </div>
                  </div>

                  {isOperator && (
                    <div className="mb-3">
                      <LocationPicker value={sectionDraft.locations} onChange={(next) => setSectionDraft((d) => (d ? { ...d, locations: next } : d))} subject="section" />
                    </div>
                  )}

                  {sectionDraft.section_type !== 'test' && (
                    <div className="mb-3 sm:max-w-sm">
                      <RequirementSelect type={sectionDraft.section_type} value={sectionDraft.requirement} onChange={(v) => setSectionDraft((d) => (d ? { ...d, requirement: v } : d))} />
                    </div>
                  )}

                  {(sectionDraft.section_type === 'page' || sectionDraft.section_type === 'acknowledge' || sectionDraft.section_type === 'task') && (
                    <RichTextEditor
                      value={sectionDraft.page_content}
                      onChange={(html) => setSectionDraft((d) => d && { ...d, page_content: html })}
                      onImageUpload={uploadInlineImage}
                      minHeight={220}
                      resetKey={`${editingSectionId ?? 'new'}:${sectionEditorTick}`}
                      {...(isOperator ? {
                        watermark: { enabled: sectionDraft.watermark_enabled, text: sectionDraft.watermark_text, orientation: sectionDraft.watermark_orientation, opacity: sectionDraft.watermark_opacity } as WatermarkConfig,
                        onWatermarkChange: (w: WatermarkConfig) => {
                          setSectionDraft((d) => d && { ...d, watermark_enabled: w.enabled, watermark_text: w.text, watermark_orientation: w.orientation, watermark_opacity: w.opacity });
                          persistProtectionIfExisting({ watermark_enabled: w.enabled, watermark_text: w.text, watermark_orientation: w.orientation, watermark_opacity: w.opacity, no_copy: sectionDraft.no_copy });
                        },
                        noCopy: sectionDraft.no_copy,
                        onNoCopyChange: (v: boolean) => {
                          setSectionDraft((d) => d && { ...d, no_copy: v });
                          persistProtectionIfExisting({ watermark_enabled: sectionDraft.watermark_enabled, watermark_text: sectionDraft.watermark_text, watermark_orientation: sectionDraft.watermark_orientation, watermark_opacity: sectionDraft.watermark_opacity, no_copy: v });
                        },
                      } : {})}
                    />
                  )}

                  {sectionDraft.section_type === 'page' && (
                    <SectionPartsEditor
                      parts={readParts(sectionDraft.config.parts)}
                      onChange={(next) => setSectionDraft((d) => (d ? { ...d, config: { ...d.config, parts: next } } : d))}
                      onImageUpload={uploadInlineImage}
                      resetKey={`${editingSectionId ?? 'new'}:${sectionEditorTick}`}
                    />
                  )}

                  {sectionDraft.section_type === 'page' && (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                      <p className="text-xs font-bold text-amber-900">Add to this section</p>
                      <p className="mb-3 mt-0.5 text-xs text-amber-800">A long article is easier to read in parts: add parts and the employee reads them one at a time. A FAQ or test added here stays part of THIS section: the employee reads, then starts the test on the same card. No separate card needed.</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setSectionDraft((d) => (d ? { ...d, config: { ...d.config, parts: addPart(readParts(d.config.parts)) } } : d))} className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">+ Add part</button>
                        <button type="button" onClick={() => { if (attachFaqOn && sectionDraft.faq_items.length > 0 && !window.confirm('Remove the FAQ from this section? Its questions are deleted when you save.')) return; setAttachFaqOn((v) => !v); }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${attachFaqOn ? 'border-violet-300 bg-violet-100 text-violet-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                          {attachFaqOn ? '− Remove FAQ' : '+ Add FAQ'}
                        </button>
                        <button type="button" onClick={() => { if (attachTestOn && sectionDraft.assessment_id && !window.confirm('Remove the test from this section? Its questions are deleted when you save the section.')) return; setAttachTestOn((v) => !v); }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${attachTestOn ? 'border-amber-300 bg-amber-100 text-amber-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                          {attachTestOn ? '− Remove test' : '+ Add test'}
                        </button>
                      </div>
                      {attachFaqOn && (
                        <div className="mt-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-600">FAQ questions ({sectionDraft.faq_items.length})</p>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={handleDownloadFaqSampleCsv} className="text-xs font-semibold text-slate-500 hover:underline">Download Sample CSV</button>
                              <button type="button" onClick={() => faqCsvInputRef.current?.click()} className="text-xs font-semibold text-indigo-600 hover:underline">Bulk Upload CSV</button>
                              {sectionDraft.faq_items.length > 0 && <button type="button" onClick={handleExportFaqCsv} className="text-xs font-semibold text-slate-500 hover:underline">Export CSV</button>}
                            </div>
                            <input ref={faqCsvInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handleImportFaqCsv(f); }} />
                          </div>
                          <FaqItemsEditor collapsible defaultOpen={sectionDraft.faq_items.length === 0} items={sectionDraft.faq_items} onChange={(next) => setSectionDraft((d) => (d ? { ...d, faq_items: next } : d))} footer={null} />
                        </div>
                      )}
                    </div>
                  )}

                  {sectionDraft.section_type === 'acknowledge' && (
                    <div className="mt-3"><AcknowledgeSettings config={sectionDraft.config} onChange={(c) => setSectionDraft((d) => (d ? { ...d, config: c } : d))} /></div>
                  )}
                  {sectionDraft.section_type === 'task' && (
                    <div className="mt-3"><TaskSettings config={sectionDraft.config} onChange={(c) => setSectionDraft((d) => (d ? { ...d, config: c } : d))} /></div>
                  )}
                  {sectionDraft.section_type === 'feedback' && <FeedbackBuilder config={sectionDraft.config} onChange={(c) => setSectionDraft((d) => (d ? { ...d, config: c } : d))} />}
                  {sectionDraft.section_type === 'contact' && <ContactSettings config={sectionDraft.config} onChange={(c) => setSectionDraft((d) => (d ? { ...d, config: c } : d))} />}

                  {(sectionDraft.section_type === 'test' || (sectionDraft.section_type === 'page' && attachTestOn)) && (
                    <div className="mt-4 space-y-4">
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="mb-3 text-xs font-semibold text-slate-500">{sectionDraft.section_type === 'page' ? 'Test on this section — the employee starts it right after reading, on the same card' : 'Test Settings — a private test just for this Day, not shared with any other section'}</p>
                        {sectionDraft.section_type === 'page' && (
                          <label className="mb-3 flex items-start gap-2 text-xs text-slate-700">
                            <input type="checkbox" className="mt-0.5" checked={sectionDraft.config.test_required !== false} onChange={(e) => setSectionDraft((d) => (d ? { ...d, config: { ...d.config, test_required: e.target.checked } } : d))} />
                            <span><b>The employee must pass this test to finish this section</b> — the day cannot be completed until then. Off = the test is there but optional.</span>
                          </label>
                        )}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="mb-1 block text-xs text-slate-500">Pass %</label>
                            <input
                              type="number" min={1} max={100}
                              value={testSettingsDraft.passing_percentage}
                              onChange={(e) => setTestSettingsDraft((d) => ({ ...d, passing_percentage: Number(e.target.value) }))}
                              className={INPUT_CLS}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-slate-500">Timer (minutes)</label>
                            <input
                              type="number" min={1} max={600}
                              value={testSettingsDraft.duration_minutes}
                              onChange={(e) => setTestSettingsDraft((d) => ({ ...d, duration_minutes: Number(e.target.value) }))}
                              className={INPUT_CLS}
                            />
                          </div>
                          <label className="mt-5 flex items-center gap-2 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={testSettingsDraft.shuffle_questions}
                              onChange={(e) => setTestSettingsDraft((d) => ({ ...d, shuffle_questions: e.target.checked }))}
                            />
                            Shuffle Questions
                          </label>
                          <label className="mt-5 flex items-center gap-2 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={testSettingsDraft.shuffle_options}
                              onChange={(e) => setTestSettingsDraft((d) => ({ ...d, shuffle_options: e.target.checked }))}
                            />
                            Shuffle Options
                          </label>
                        </div>
                        <label className="mt-3 flex items-start gap-2 text-xs text-slate-700">
                          <input type="checkbox" className="mt-0.5" checked={testSettingsDraft.must_pass} onChange={(e) => setTestSettingsDraft((d) => ({ ...d, must_pass: e.target.checked }))} />
                          <span><b>Employees must pass this test</b> — it shows in Reports → Pending tests until they pass, and the next step stays locked until then. Off = optional.</span>
                        </label>
                        <p className="mt-2 text-xs text-slate-400">
                          Employees get {testSettingsDraft.duration_minutes} minute(s) and need {testSettingsDraft.passing_percentage}% to pass. Score shows up in Results and Reports automatically. Save this section once to store these settings.
                        </p>
                      </div>

                      {sectionDraft.assessment_id ? (
                        <div>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-500">Questions ({testQuestions.length})</p>
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={handleDownloadSampleCsv} className="text-xs font-semibold text-slate-500 hover:underline">Download Sample CSV</button>
                              <button type="button" onClick={() => csvInputRef.current?.click()} disabled={importingCsv} className="text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-50">
                                {importingCsv ? 'Importing…' : 'Bulk Upload CSV'}
                              </button>
                              {testQuestions.length > 0 && (
                                <button type="button" onClick={handleExportCsv} className="text-xs font-semibold text-slate-500 hover:underline">Export CSV</button>
                              )}
                            </div>
                            <input
                              ref={csvInputRef}
                              type="file"
                              accept=".csv"
                              className="hidden"
                              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handleImportCsv(f); }}
                            />
                          </div>
                          <TestQuestionsEditor
                            collapsible
                            assessmentId={sectionDraft.assessment_id}
                            questions={testQuestions}
                            optionsByQuestion={testQuestionOptions}
                            onSaved={() => reloadTestQuestions(sectionDraft.assessment_id!)}
                            showToast={showToast}
                            aiSourceText={sectionDraft.section_type === 'page'
                              // a test inside a reading card is made from THAT card's own text (as typed now), not from the other cards
                              ? [`${sectionDraft.title}\n${htmlToText(sectionDraft.page_content)}`, partsText(sectionDraft.config.parts, htmlToText)].filter(Boolean).join('\n\n')
                              : sections.filter((s) => s.section_type === 'page').map((s) => `${s.title}\n${htmlToText(s.page_content)}`).join('\n\n')}
                          />
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">Save this section once (below) to unlock adding questions.</p>
                      )}
                    </div>
                  )}

                  {sectionDraft.section_type === 'projects' && (
                    <InductionCardProjects
                      sectionId={editingSectionId && editingSectionId !== 'new' ? editingSectionId : null}
                      projectIds={sectionDraft.project_ids ?? []}
                      onIdsChange={handleCardProjectsChanged}
                    />
                  )}

                  {sectionDraft.section_type === 'faq' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-500">Questions ({sectionDraft.faq_items.length})</p>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={handleDownloadFaqSampleCsv} className="text-xs font-semibold text-slate-500 hover:underline">Download Sample CSV</button>
                          <button type="button" onClick={() => faqCsvInputRef.current?.click()} className="text-xs font-semibold text-indigo-600 hover:underline">Bulk Upload CSV</button>
                          {sectionDraft.faq_items.length > 0 && (
                            <button type="button" onClick={handleExportFaqCsv} className="text-xs font-semibold text-slate-500 hover:underline">Export CSV</button>
                          )}
                        </div>
                        <input
                          ref={faqCsvInputRef}
                          type="file"
                          accept=".csv"
                          className="hidden"
                          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handleImportFaqCsv(f); }}
                        />
                      </div>
                      <FaqItemsEditor
                        collapsible
                        defaultOpen={sectionDraft.faq_items.length === 0}
                        items={sectionDraft.faq_items}
                        onChange={(next) => setSectionDraft((d) => (d ? { ...d, faq_items: next } : d))}
                        footer={(
                          <>
                            <button type="button" onClick={cancelSectionEdit} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                            <button type="button" onClick={handleSaveSection} disabled={savingSection} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                              {savingSection ? 'Saving…' : 'Save Section'}
                            </button>
                          </>
                        )}
                      />
                    </div>
                  )}

                  {sectionDraft.section_type !== 'faq' && (
                    <div className="mt-4 flex justify-end gap-2">
                      <button onClick={cancelSectionEdit} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                      <button onClick={handleSaveSection} disabled={savingSection} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                        {savingSection ? 'Saving…' : 'Save Section'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button onClick={startNewSection} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">+ Add Section</button>
                  <button onClick={startNewFeedbackSection} className="rounded-xl border border-pink-200 bg-pink-50 px-4 py-2 text-sm font-semibold text-pink-700 hover:bg-pink-100">+ Add training feedback card</button>
                </div>
              )}
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2">
            <button onClick={() => void closeDayEditor()} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button onClick={handleSaveDay} disabled={savingDay} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {savingDay ? 'Saving…' : 'Save Day'}
            </button>
          </div>
        </div>

        {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {previewModal}
      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Induction</h2>
        <p className="mt-1 text-sm text-slate-500">A simple, day-by-day onboarding program for new employees. For every Day you choose when it opens: anytime, right after the previous day, or on the next date.</p>
      </div>

      {user?.companyId && <InductionCompletionSettings companyId={user.companyId} showToast={showToast} />}

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <p className="mb-3 text-sm font-semibold text-slate-700">Employees in Induction</p>
        <div className="mb-4 flex gap-2">
          <select value={pickEmployeeId} onChange={(e) => setPickEmployeeId(e.target.value)} className={`${INPUT_CLS} flex-1`}>
            <option value="">— Select an employee —</option>
            {unassignedEmployees.map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name} ({e.employee_code})</option>)}
          </select>
          <button onClick={handleAssign} disabled={!pickEmployeeId || assigning} className="flex-shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            {assigning ? 'Assigning…' : 'Assign'}
          </button>
        </div>
        {assignments.length === 0 ? (
          <p className="text-sm text-slate-400">No one assigned yet.</p>
        ) : (
          <div className="space-y-2">
            {assignments.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${a.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {a.status === 'active' ? 'In Induction' : 'Completed'}
                  </span>
                  <p className="text-sm font-semibold text-slate-800">{employeeName(a.employee_id)}</p>
                </div>
                <div className="flex gap-2">
                  {a.status === 'active' ? (
                    <button onClick={() => handleMarkComplete(a.id)} className="text-xs font-semibold text-emerald-600 hover:underline">Mark Complete</button>
                  ) : (
                    <button onClick={() => handleReactivate(a.id)} className="text-xs font-semibold text-indigo-600 hover:underline">Reactivate</button>
                  )}
                  <button onClick={() => handleRemoveAssignment(a.id)} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-700">All Days</p>
          <div className="flex flex-wrap gap-2">
            {branches.length > 1 && (
              <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={`${INPUT_CLS} w-auto`}>
                <option value="all">All branches</option>
                <option value="generic">Shared only</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.branch_name} only</option>)}
              </select>
            )}
            <button onClick={() => setReorderOpen(true)} disabled={days.length < 2} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">
              Reorder Days
            </button>
            <button onClick={() => setPreviewAllOpen(true)} disabled={days.length === 0} className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40" title="See the whole Induction the way an employee sees it">👁 Preview whole Induction</button>
            <button onClick={() => setCopyAllOpen(true)} disabled={days.length === 0} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-40" title="Make a new Course from these Days">📚 Copy days to a new Course</button>
            <button onClick={() => void handleUpdateAllCopies()} disabled={days.length === 0 || updatingCopies} className="rounded-xl border border-violet-200 px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-40" title="Bring the changes of these Days across to the Course Modules copied from them">{updatingCopies ? 'Updating…' : '🔄 Update copied Modules'}</button>
            <button onClick={startNewDay} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">+ New Day</button>
          </div>
        </div>
        {days.length > 1 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <span className="font-semibold text-slate-700">Set every day to:</span>
            {UNLOCK_CHOICES.map((c) => (
              <button key={c.value} type="button" onClick={() => void handleSetAllUnlock(c.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                {c.short}
              </button>
            ))}
            <span className="w-full text-xs text-slate-400">Or choose it day by day with Edit.</span>
          </div>
        )}
        <div className="space-y-2">
          {days.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">No days yet — add one above.</p>
          ) : (
            [...days]
              .sort((a, b) => a.display_order - b.display_order)
              .filter((d) => branchFilter === 'all' || (branchFilter === 'generic' ? !d.branch_id : d.branch_id === branchFilter))
              .map((d, i) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                <div className="flex items-center gap-3">
                  {d.thumbnail_url ? (
                    <img src={d.thumbnail_url} alt="" className="h-10 w-10 flex-shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-slate-100" />
                  )}
                  <div>
                  <p className="text-sm font-semibold text-slate-800">{withLabel(listLabels[i], d.title)}</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${d.branch_id ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-500'}`}>
                      {branchName(d.branch_id)}
                    </span>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${isStandaloneDay(d) || d.unlock_mode === 'anytime' ? 'bg-emerald-50 text-emerald-700' : d.unlock_mode === 'after_previous' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>
                      {isStandaloneDay(d) ? 'Standalone · always open' : UNLOCK_CHOICES.find((c) => c.value === (d.unlock_mode ?? 'next_day'))?.short}
                    </span>
                    {d.locations && d.locations.length > 0 && <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">📍 {d.locations.map(locationLabel).join(', ')}</span>}
                    {staleDayIds.has(d.id) && <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title="This Day changed after its linked Course Module was last updated. Open it and press Update the Module now.">⚠ Linked Module is behind</span>}
                    {isLocked('induction_day', d.id) && <span title={LOCKED_MESSAGE} className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">🔒 Locked</span>}
                    {isLocked('induction_day', d.id) && <AskOwnerButton kind="induction_day" id={d.id} title={d.title} small />}
                    <OwnerUpdatedBadge kind="induction_day" id={d.id} />
                    {!d.active && <span className="inline-flex items-center rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">🙈 Hidden from trainees</span>}
                  </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {branches.length > 1 && !d.branch_id && (
                    <>
                      <select
                        value={cloneTargets[d.id] ?? ''}
                        onChange={(e) => setCloneTargets((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">Clone to branch…</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.branch_name}</option>)}
                      </select>
                      <button
                        onClick={() => handleCloneDay(d.id)}
                        disabled={!cloneTargets[d.id] || cloningDayId === d.id}
                        className="text-xs font-semibold text-violet-600 hover:underline disabled:opacity-40"
                      >
                        {cloningDayId === d.id ? 'Cloning…' : 'Clone'}
                      </button>
                    </>
                  )}
                  <button onClick={() => setCopyToCourseDay(d)} className="text-xs font-semibold text-violet-700 hover:underline" title="Make this Day a Module of a Course">📚 Copy to Course</button>
                  <button onClick={() => void toggleDayHidden(d)} title="Hide this whole day from trainees (for example if your company's training is shorter)" className={`rounded-full px-2.5 py-0.5 text-xs font-bold transition ${d.active ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-slate-800 text-white hover:bg-slate-700'}`}>
                    {d.active ? '🙈 Hide' : '👁 Show'}
                  </button>
                  <button onClick={() => setPreviewDay(d)} className="text-xs font-semibold text-emerald-700 hover:underline">👁 Preview</button>
                  {d.company_id === ownCompanyId() && <OwnerLockSwitch kind="induction_day" id={d.id} compact />}
                  <button onClick={() => startEditDay(d)} className="text-xs font-semibold text-indigo-600 hover:underline">{isLocked('induction_day', d.id) ? 'Open' : 'Edit'}</button>
                  <button onClick={() => handleDeleteDay(d.id)} className="text-xs font-semibold text-red-500 hover:underline">Delete</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {copyToCourseDay && (
        <CopyDayModuleModal mode="day-to-course" sourceId={copyToCourseDay.id} sourceName={copyToCourseDay.title} onClose={() => setCopyToCourseDay(null)} onCopied={fetchAll} />
      )}

      {previewAllOpen && <InductionPreview onClose={() => setPreviewAllOpen(false)} />}

      {copyAllOpen && (
        <CopyDaysToNewCourseModal days={days.map((d) => ({ id: d.id, title: d.title }))} onClose={() => setCopyAllOpen(false)} onCopied={fetchAll} />
      )}

      {reorderOpen && (
        <ReorderDaysModal days={days} saving={reordering} onReorder={handleReorderDays} onClose={() => setReorderOpen(false)} />
      )}

      {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

export default InductionManagement;
