import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "../../constants/routes";

import { getCurrentQuizAdmin, canEditQuizContent } from "../../services/quiz/quizAdminSession";
import { getCompanySessionResults } from "../../repositories/quiz/quizAnalyticsRepository";
import { listQuizzes } from "../../repositories/quiz/quizRepository";
import { listFinalResults, deleteFinalResult, listFinalUploads } from "../../repositories/quiz/quizFinalResultRepository";
import { getSettings } from "../../repositories/quiz/quizSettingsRepository";
import {
  listFoldersForCompany,
  createFolder,
  renameFolder,
  deleteFolder,
  listFolderExamSessions,
  removeExamSessionFromFolder,
  type FolderExamSession,
} from "../../repositories/quiz/quizResultFolderRepository";
import { buildDetailedReportCsv } from "../../services/quiz/quizReportService";
import { downloadCsvFile } from "../../services/quiz/quizCsvService";
import SessionResultCard from "../../components/quiz/SessionResultCard";
import FinalFolderReport from "../../components/quiz/FinalFolderReport";
import type { QuizFinalResult, QuizFinalUpload, QuizSessionResultRow, QuizResultFolder, CertEligibility } from "../../types/quiz";

/** A permanent, organized home for final-test results — stored on its own, separate from the Results tab.
 * "Save to Final Result" in Results makes a frozen copy of a session in a folder here; deleting that session
 * (or clearing Results) later never touches the copy, and deleting a copy here never touches the session. */
export default function QuizFinalResultPage() {
  const admin = getCurrentQuizAdmin();
  const canEdit = canEditQuizContent();

  const [finals, setFinals] = useState<QuizFinalResult[]>([]);
  /** Participants that still exist in a live session — only they can still be issued a certificate from here. */
  const [livePids, setLivePids] = useState<Set<string>>(new Set());
  const [folders, setFolders] = useState<QuizResultFolder[]>([]);
  const [examSessions, setExamSessions] = useState<FolderExamSession[]>([]);
  const [uploads, setUploads] = useState<QuizFinalUpload[]>([]);
  const [certEligibility, setCertEligibility] = useState<CertEligibility>("all_pass");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [expanded, setExpanded] = useState<string | null>(null);
  const [certMinByQuiz, setCertMinByQuiz] = useState<Map<string, number>>(new Map());

  const [expandedFolder, setExpandedFolder] = useState<string | null>(null);
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);

  function refresh() {
    if (!admin) return;
    setLoading(true);
    Promise.all([
      listFinalResults(admin.company_id),
      getCompanySessionResults(admin.company_id).catch(() => []),
      getSettings(admin.company_id),
      listFoldersForCompany(admin.company_id),
      listFolderExamSessions(admin.company_id).catch(() => [] as FolderExamSession[]),
      listFinalUploads(admin.company_id).catch(() => [] as QuizFinalUpload[]),
      listQuizzes(admin.company_id).catch(() => []),
    ])
      .then(([fr, r, settings, f, ex, up, quizList]) => {
        setCertMinByQuiz(new Map(quizList.filter((q) => q.cert_min_pct).map((q) => [q.id, q.cert_min_pct as number])));
        setExamSessions(ex);
        setUploads(up);
        setFinals(fr);
        setLivePids(new Set(r.map((x) => x.participant_id)));
        setCertEligibility(settings.cert_eligibility);
        setFolders(f);
      })
      .finally(() => setLoading(false));
  }

  useEffect(refresh, [admin]);

  function toggle(id: string) {
    setExpanded((cur) => (cur === id ? null : id));
  }

  async function handleDeleteFinal(id: string) {
    if (!confirm("Delete this Final Result record? Only this saved copy is deleted — the original session in Results (if it still exists) is not touched. This cannot be undone.")) return;
    try {
      await deleteFinalResult(id);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete the record.");
    }
  }

  async function handleCreateFolder() {
    if (!admin || !newFolderName.trim()) return;
    setFolderBusy(true);
    try {
      await createFolder(admin.company_id, newFolderName.trim(), admin.id);
      setNewFolderName("");
      setShowNewFolderForm(false);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create folder.");
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleRenameFolder(folderId: string) {
    if (!renameValue.trim()) return;
    setFolderBusy(true);
    try {
      await renameFolder(folderId, renameValue.trim());
      setRenamingFolderId(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to rename folder.");
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleDeleteFolder(folderId: string) {
    if (!confirm("Delete this folder? It must be empty — move any sessions out first.")) return;
    try {
      await deleteFolder(folderId);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete folder.");
    }
  }

  function handleFolderDownload(folderName: string, rows: QuizSessionResultRow[]) {
    const stamp = new Date().toISOString().slice(0, 10);
    const safeName = folderName.trim().replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "batch";
    downloadCsvFile(`quiz-${safeName}-${stamp}.csv`, buildDetailedReportCsv(rows));
  }

  if (loading) return <div className="text-slate-500 text-sm">Loading…</div>;

  return (
    <div className="space-y-6 pb-16">
      <div>
        <h1 className="text-xl font-bold text-white">📁 Final Result</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          In Results, use “Save to Final Result” on a session to keep a permanent, organized copy here. It is stored separately — deleting the session (or clearing Results) never deletes it. Open a folder to upload an Excel round, see everyone's rounds side by side with feedback, and download one final report.
        </p>
      </div>

      {error && (
        <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">{error}</div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-semibold text-white">Folders</h2>
          {canEdit && (
            <button
              onClick={() => setShowNewFolderForm((v) => !v)}
              className="text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white rounded-lg px-4 py-2"
            >
              + New Folder
            </button>
          )}
        </div>

        {showNewFolderForm && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              autoFocus
              className="flex-1 min-w-[12rem] rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white outline-none focus:border-violet-500"
              placeholder="e.g. Batch No 12"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreateFolder();
              }}
            />
            <button
              onClick={handleCreateFolder}
              disabled={folderBusy || !newFolderName.trim()}
              className="text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white rounded-lg px-4 py-2"
            >
              Create
            </button>
            <button
              onClick={() => {
                setShowNewFolderForm(false);
                setNewFolderName("");
              }}
              className="text-sm font-semibold text-slate-400 hover:text-slate-200 px-3 py-2"
            >
              Cancel
            </button>
          </div>
        )}

        {folders.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-500 border border-dashed border-slate-800 rounded-xl">
            No batch folders yet — go to Results, open a session, choose “Save to Final Result” and create a folder.
          </div>
        ) : (
          <div className="space-y-3">
            {folders.map((f) => {
              const folderFinals = finals.filter((x) => x.folder_id === f.id);
              const folderExams = examSessions.filter((x) => x.folder_id === f.id);
              const folderUploads = uploads.filter((x) => x.folder_id === f.id);
              const folderRows = folderFinals.flatMap((x) => x.rows);
              const isFolderOpen = expandedFolder === f.id;
              const isRenaming = renamingFolderId === f.id;

              return (
                <div key={f.id} className="border border-slate-800 rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between gap-3 p-4 bg-slate-950/40">
                    {isRenaming ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          autoFocus
                          className="flex-1 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-sm text-white outline-none focus:border-violet-500"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameFolder(f.id);
                          }}
                        />
                        <button
                          onClick={() => handleRenameFolder(f.id)}
                          disabled={folderBusy || !renameValue.trim()}
                          className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 disabled:opacity-40"
                        >
                          Save
                        </button>
                        <button onClick={() => setRenamingFolderId(null)} className="text-xs font-semibold text-slate-400 hover:text-slate-200">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        className="flex-1 text-left flex items-center gap-2"
                        onClick={() => setExpandedFolder(isFolderOpen ? null : f.id)}
                      >
                        <span className="text-lg">📁</span>
                        <span className="font-semibold text-sm text-white">{f.name}</span>
                        <span className="text-xs text-slate-500">
                          {folderFinals.length + folderExams.length + folderUploads.length} record{folderFinals.length + folderExams.length + folderUploads.length === 1 ? "" : "s"}
                        </span>
                        <span className="text-slate-500 ml-auto">{isFolderOpen ? "▲" : "▼"}</span>
                      </button>
                    )}
                    {canEdit && !isRenaming && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            setRenamingFolderId(f.id);
                            setRenameValue(f.name);
                          }}
                          className="text-xs font-semibold text-slate-400 hover:text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1.5"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => handleDeleteFolder(f.id)}
                          className="text-xs font-semibold text-red-300 hover:text-red-200 border border-red-900/50 rounded-lg px-2.5 py-1.5"
                        >
                          🗑
                        </button>
                      </div>
                    )}
                  </div>

                  {isFolderOpen && (
                    <div className="p-4 space-y-3 border-t border-slate-800">
                      {folderRows.length > 0 && (
                        <div className="flex justify-end">
                          <button
                            onClick={() => handleFolderDownload(f.name, folderRows)}
                            className="text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-amber-950 rounded-lg px-3 py-1.5"
                          >
                            ⬇ Download this batch's record
                          </button>
                        </div>
                      )}
                      {folderExams.map((x) => (
                        <div key={x.id} className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wide rounded-full px-2 py-0.5 bg-violet-500/15 text-violet-300">Exam</span>
                          <Link to={ROUTES.QUIZ_ADMIN_EXAM_HOST.replace(":sessionId", x.id)} className="flex-1 min-w-0 text-sm text-white hover:text-violet-200 truncate">
                            {x.title}
                            <span className="text-xs text-slate-500 ml-2">{new Date(x.created_at).toLocaleDateString()} · {x.joined} employee{x.joined === 1 ? "" : "s"}{x.finished_at ? "" : " · running"}</span>
                          </Link>
                          {canEdit && (
                            <button
                              onClick={() => { void (async () => { setFolderBusy(true); try { await removeExamSessionFromFolder(x.id); refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Failed."); } finally { setFolderBusy(false); } })(); }}
                              disabled={folderBusy}
                              className="text-xs font-semibold text-slate-400 hover:text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1.5 disabled:opacity-40 shrink-0"
                            >
                              ↩ Remove
                            </button>
                          )}
                        </div>
                      ))}
                      {admin && (
                        <FinalFolderReport
                          folder={{ id: f.id, name: f.name }}
                          finals={folderFinals}
                          exams={folderExams}
                          uploads={folderUploads}
                          companyId={admin.company_id}
                          adminId={admin.id}
                          canEdit={canEdit}
                          onChanged={refresh}
                        />
                      )}
                      {folderFinals.length === 0 && folderExams.length === 0 && folderUploads.length === 0 ? (
                        <div className="text-xs text-slate-500 text-center py-4">Empty — in Results, open a session and choose “Save to Final Result” (Live Quiz), or file an exam from its results page (Exams).</div>
                      ) : (
                        folderFinals.map((x) => (
                          <SessionResultCard
                            key={x.id}
                            session={{ ended_at: x.ended_at }}
                            rows={x.rows}
                            isOpen={expanded === x.id}
                            onToggle={() => toggle(x.id)}
                            distribution={x.distribution}
                            certEligibility={certEligibility}
                            certMinByQuiz={certMinByQuiz}
                            companyId={admin?.company_id ?? null}
                            certParticipantIds={livePids}
                            actions={
                              canEdit ? (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    onClick={() => handleDeleteFinal(x.id)}
                                    title="Delete this saved record (the original session is not touched)"
                                    className="text-xs font-semibold text-red-300 hover:text-red-200 border border-red-900/50 rounded-lg px-2.5 py-1.5"
                                  >
                                    🗑
                                  </button>
                                </div>
                              ) : undefined
                            }
                          />
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
