import { useEffect, useState } from "react";

import type { CertificateRule } from "../../hooks/quiz/useCertificateRule";
import type { CertEligibility } from "../../types/quiz";

const WHO: { value: CertEligibility; label: string }[] = [
  { value: "top1", label: "Only 1st rank" },
  { value: "top2", label: "Top 2" },
  { value: "top3", label: "Top 3" },
  { value: "all_pass", label: "Everyone who passes" },
];

/** The certificate switch on the host screen of a running quiz / exam: is it ON, who gets it, change it right there. */
export default function CertificateControl({ rule, kind, canEdit }: { rule: CertificateRule; kind: "quiz" | "exam"; canEdit: boolean }) {
  const [minText, setMinText] = useState("");
  const [minError, setMinError] = useState("");
  useEffect(() => { setMinText(String(rule.minPct)); setMinError(""); }, [rule.minPct]);

  if (!rule.loaded) return rule.error ? <p className="text-xs text-red-300">{rule.error}</p> : null;
  const locked = !canEdit || rule.saving;
  const aboveP = rule.minPct > rule.passPct;

  function saveMin() {
    const value = Number(minText);
    if (!Number.isInteger(value) || value < rule.passPct || value > 100) {
      setMinError(`Enter a whole number from ${rule.passPct} (the pass mark) to 100.`);
      return;
    }
    setMinError("");
    rule.setMinPct(value);
  }

  return (
    <div className={`rounded-2xl border p-3 sm:p-4 text-left bg-slate-900 ${rule.on ? "border-emerald-500/60" : "border-red-500/60"}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          🎖️ Certificate
          <span className={`text-xs font-black rounded-full px-2.5 py-0.5 ${rule.on ? "bg-emerald-400 text-emerald-950" : "bg-red-500 text-white"}`}>{rule.on ? "ON" : "OFF"}</span>
          {rule.saved && !rule.saving && <span className="text-[11px] font-semibold text-emerald-300">✓ Saved</span>}
        </div>
        <button
          type="button"
          onClick={() => rule.setOn(!rule.on)}
          disabled={locked}
          className={`text-sm font-semibold rounded-lg px-4 py-2 disabled:opacity-50 ${rule.on ? "border border-slate-600 text-slate-200 hover:bg-slate-800" : "bg-emerald-500 hover:bg-emerald-400 text-emerald-950"}`}
        >
          {rule.on ? "Turn certificate OFF" : "Turn certificate ON"}
        </button>
      </div>

      {rule.on && (
        <form className="mt-3 flex items-center gap-2 flex-wrap" onSubmit={(e) => { e.preventDefault(); saveMin(); }} noValidate>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            Certificate from
            <input
              type="number"
              inputMode="numeric"
              value={minText}
              onChange={(e) => setMinText(e.target.value)}
              disabled={locked}
              className="w-20 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-sm text-center text-white outline-none focus:border-amber-400 disabled:opacity-60"
            />
            % marks
          </label>
          {minText !== String(rule.minPct) && (
            <button type="submit" disabled={locked} className="text-xs font-semibold rounded-lg bg-amber-400 hover:bg-amber-300 text-amber-950 px-3 py-1.5 disabled:opacity-50">Save</button>
          )}
          <span className="text-[11px] text-slate-400">Pass mark is {rule.passPct}%</span>
          {minError && <span className="basis-full text-xs text-red-300">{minError}</span>}
        </form>
      )}

      {rule.on && (
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-300">Who gets it:</span>
          {WHO.map((w) => (
            <button
              key={w.value}
              type="button"
              aria-pressed={rule.who === w.value}
              onClick={() => { if (rule.who !== w.value) rule.setWho(w.value); }}
              disabled={locked}
              className={`text-xs font-semibold rounded-full px-3 py-1.5 border disabled:opacity-60 ${rule.who === w.value ? "bg-amber-400 border-amber-400 text-amber-950" : "border-slate-600 text-slate-300 hover:bg-slate-800"}`}
            >
              {rule.who === w.value ? "✓ " : ""}{w.value === "all_pass" && aboveP ? `Everyone with ${rule.minPct}%+` : w.label}
            </button>
          ))}
        </div>
      )}

      <p className="mt-2 text-[11px] text-slate-400">
        {!rule.on
          ? `No certificate will be given for this ${kind}. You can turn it on even after the ${kind} ends.`
          : kind === "exam"
            ? `Only candidates with ${rule.minPct}% or more can get one. Download them from the results table after the exam ends.`
            : `Only players with ${rule.minPct}% or more can get one, on their own screen or from this screen after the quiz ends.`}
        {" "}This choice stays on this {kind} for next time too.
        {!canEdit && " You have view access only."}
      </p>
      {rule.error && <p className="mt-1 text-xs text-red-300">{rule.error}</p>}
    </div>
  );
}
