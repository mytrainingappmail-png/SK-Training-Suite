import { useState } from "react";
import type { ReactNode } from "react";

import { setSessionSaveResult } from "../../repositories/quiz/quizSessionRepository";

/** Remembered on this device only: the trainer's TV laptop can keep the options hidden. */
const HIDDEN_KEY = "sk_quiz_host_options_hidden";

function readHidden(): boolean {
  try { return localStorage.getItem(HIDDEN_KEY) === "1"; } catch { return false; }
}

/**
 * The trainer's private switches on the screen of a running quiz / exam: save the result or not,
 * and the certificate box (passed in as children). The whole block can be hidden while the screen is on a TV.
 */
export default function HostOptions({ kind, sessionId, saving: saveOn, showSaveSwitch, canEdit, onSaveChange, children }: {
  kind: "quiz" | "exam";
  sessionId: string;
  /** false = practice: nothing from this run is kept */
  saving: boolean;
  /** open test links always save */
  showSaveSwitch: boolean;
  canEdit: boolean;
  onSaveChange: (save: boolean) => void;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(readHidden);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function hide(next: boolean) {
    setHidden(next);
    try { localStorage.setItem(HIDDEN_KEY, next ? "1" : "0"); } catch { /* private mode: it just is not remembered */ }
  }

  async function change(save: boolean) {
    if (!save && !window.confirm(`Do not save this ${kind}'s result?\n\nNothing from this run will be kept: no results and no certificates. It is deleted after you leave this screen.\n\nUntil you leave, you can switch saving back ON.`)) return;
    setBusy(true);
    setError("");
    try {
      await setSessionSaveResult(kind, sessionId, save);
      onSaveChange(save);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Not changed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (hidden) {
    return (
      <div className="flex justify-end">
        <button type="button" onClick={() => hide(false)} title="Show options" aria-label="Show options" className="text-sm text-slate-500 hover:text-white border border-slate-800 rounded-lg px-2.5 py-1">⚙</button>
      </div>
    );
  }

  return (
    <div className="space-y-2 text-left">
      <div className="flex justify-end">
        <button type="button" onClick={() => hide(true)} className="text-xs font-semibold text-slate-300 hover:text-white border border-slate-700 rounded-lg px-3 py-1.5">🙈 Hide from screen</button>
      </div>

      {showSaveSwitch && (
        <div className={`rounded-2xl border p-3 sm:p-4 bg-slate-900 ${saveOn ? "border-emerald-500/60" : "border-red-500/60"}`}>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              💾 Save result
              <span className={`text-xs font-black rounded-full px-2.5 py-0.5 ${saveOn ? "bg-emerald-400 text-emerald-950" : "bg-red-500 text-white"}`}>{saveOn ? "ON" : "OFF"}</span>
            </div>
            <button
              type="button"
              onClick={() => void change(!saveOn)}
              disabled={!canEdit || busy}
              className={`text-sm font-semibold rounded-lg px-4 py-2 disabled:opacity-50 ${saveOn ? "border border-slate-600 text-slate-200 hover:bg-slate-800" : "bg-emerald-500 hover:bg-emerald-400 text-emerald-950"}`}
            >
              {saveOn ? "Turn saving OFF (practice)" : "Turn saving ON"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {saveOn
              ? `This result will be kept in Results. Running it only as practice? Turn saving OFF.`
              : `Practice: nothing from this ${kind} is kept - it is deleted after you leave this screen. To keep it, turn saving ON before you leave.`}
          </p>
          {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
        </div>
      )}

      {saveOn
        ? children
        : <p className="rounded-2xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-400">🎖️ No certificates while the result is not being saved.</p>}
    </div>
  );
}
