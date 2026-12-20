// "Company Controls" (platform owner only): the owner decides how every feature behaves for each company - switches, limits and rules of
// Live Quiz / Exam, Surveys, AI Practice, Induction, Performance Tracker, Calling App and Backup. A company itself can only change its own
// content and appearance (names, logos, wording, colours, music files). The screen draws itself from the database's own column list and
// rules, so a setting added in future appears here without any change to this file.

import { useEffect, useMemo, useState } from "react";
import { loadCompanies } from "../../services/company/companyService";
import { getCompanySettings, setCompanySetting, setSettingForAllCompanies, setCompanySettingsLock, type ControlColumn, type ControlTable } from "../../repositories/company/companyControlsRepository";
import type { Company } from "../../types/company";
import { labelOf, rulesFor } from "../../utils/settingsRules";

const TEMPLATE = "__template__";
const TABLE_TITLES: Record<string, { title: string; hint: string }> = {
  quiz_settings: { title: "Live Quiz & Exam", hint: "How quizzes and exams run: answer feedback, ranks, certificates, answer paper, live top ranks, join rules." },
  survey_settings: { title: "Surveys", hint: "Survey timing." },
  practice_settings: { title: "AI Practice", hint: "Whether AI Practice is on, and the daily limit per person." },
  induction_settings: { title: "Induction", hint: "How days complete and when the induction certificate is given." },
  pt_settings: { title: "Performance Tracker", hint: "Targets, scoring, leaderboard formula, reminders and what is tracked." },
  calling_app_settings: { title: "Calling App", hint: "Auto-distribution of leads." },
  company_backup_settings: { title: "Backup & Restore", hint: "Weekly automatic backup and how many backups are kept." },
  owner_lock_settings: { title: "Owner's content lock", hint: "ON: the Courses, Induction Days and Projects you send to this company are locked — the company can hide them but not edit or delete them. Which of your items are locked is set in Content Distribution (or on each item). OFF: this company can edit and delete the copies it received." },
  learning_settings: { title: "Reading extras & engagement", hint: "Quick check questions after a part, the Congratulations screen, the Today's 5 minutes card, the learning streak and badges, the Today's tasks card, revision cards and star ratings." },
};

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onChange} disabled={disabled} role="switch" aria-checked={on}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-indigo-600" : "bg-slate-300"}`}>
      <span className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-white transition ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

function Field({ col, value, checks, onSave, onApplyAll, canApplyAll }: { col: ControlColumn; value: unknown; checks: string[]; onSave: (v: unknown) => Promise<void>; onApplyAll: (v: unknown) => Promise<void>; canApplyAll: boolean }) {
  const rules = useMemo(() => rulesFor(col.name, checks), [col.name, checks]);
  const [draft, setDraft] = useState<string>(value == null ? "" : String(value));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState("");
  useEffect(() => { setDraft(value == null ? "" : String(value)); }, [value]);

  async function commit(v: unknown) {
    setState("saving"); setErr("");
    try { await onSave(v); setState("saved"); setTimeout(() => setState("idle"), 1800); }
    catch (e) { setState("error"); setErr(e instanceof Error ? e.message : "Could not save."); setDraft(value == null ? "" : String(value)); }
  }

  const isNum = ["int4", "int8", "numeric"].includes(col.type);
  const input = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-indigo-500";
  let control: React.ReactNode;
  if (col.type === "bool") {
    control = <Toggle on={value === true} disabled={state === "saving"} onChange={() => commit(!(value === true))} />;
  } else if (rules.options) {
    control = (
      <select className={input} value={draft} disabled={state === "saving"} onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }}>
        {!rules.options.includes(draft) && <option value={draft}>{draft || "—"}</option>}
        {rules.options.map((o) => <option key={o} value={o}>{labelOf(o)}</option>)}
      </select>
    );
  } else if (isNum) {
    control = (
      <input type="number" className={`${input} w-28`} value={draft} min={rules.min} max={rules.max} step={col.type === "numeric" ? "any" : 1}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== "" && draft !== String(value ?? "")) commit(Number(draft)); else if (draft === "" && col.nullable && value != null) commit(null); else setDraft(value == null ? "" : String(value)); }} />
    );
  } else if (col.type === "time") {
    control = <input type="time" className={input} value={draft.slice(0, 5)} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft && draft.slice(0, 5) !== String(value ?? "").slice(0, 5)) commit(draft.slice(0, 5)); }} />;
  } else {
    control = <input type="text" className={`${input} w-full max-w-sm`} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== String(value ?? "")) commit(draft === "" && col.nullable ? null : draft); }} />;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-800">{labelOf(col.name)}</div>
        {(rules.min !== undefined || rules.max !== undefined) && <div className="text-[11px] text-slate-400">Allowed: {rules.min ?? "any"} to {rules.max ?? "any"}</div>}
        {state === "error" && <div className="text-[11px] text-red-600">{err}</div>}
      </div>
      <div className="flex items-center gap-2">
        {control}
        <span className="w-14 text-[11px]">
          {state === "saving" && <span className="text-slate-400">Saving…</span>}
          {state === "saved" && <span className="font-semibold text-emerald-600">Saved ✓</span>}
        </span>
        {canApplyAll && <button type="button" disabled={state === "saving" || value === undefined}
          title="Give every company this same value"
          onClick={async () => {
            if (!window.confirm(`Set "${labelOf(col.name)}" to this value for EVERY company?`)) return;
            setState("saving"); setErr("");
            try { await onApplyAll(value === undefined ? null : value); setState("saved"); setTimeout(() => setState("idle"), 1800); }
            catch (e) { setState("error"); setErr(e instanceof Error ? e.message : "Could not apply."); }
          }}
          className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-40">
          All companies
        </button>}
      </div>
    </div>
  );
}

function CompanyControls() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState("");
  const isTemplate = companyId === TEMPLATE;
  const target = isTemplate ? null : companyId;
  const [tables, setTables] = useState<ControlTable[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadCompanies()
      .then((rows) => { setCompanies(rows); setCompanyId(rows[0]?.id ?? ""); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load companies."));
  }, []);

  useEffect(() => {
    if (!companyId) return;
    setLoading(true); setError("");
    getCompanySettings(target)
      .then((rows) => setTables(rows))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load settings."))
      .finally(() => setLoading(false));
  }, [companyId]);

  async function save(table: string, column: string, value: unknown) {
    await setCompanySetting(target, table, column, value);
    setTables((prev) => prev.map((t) => (t.table === table ? { ...t, values: { ...(t.values ?? {}), [column]: value } } : t)));
  }

  async function applyAll(table: string, column: string, value: unknown) {
    await setSettingForAllCompanies(table, column, value);
  }

  const company = companies.find((c) => c.id === companyId);

  async function toggleLock(locked: boolean) {
    setError("");
    try {
      await setCompanySettingsLock(companyId, locked);
      setCompanies((prev) => prev.map((c) => (c.id === companyId ? { ...c, settings_locked: locked } : c)));
    } catch (e) { setError(e instanceof Error ? e.message : "The lock could not be saved."); }
  }

  return (
    <div className="space-y-5 p-3 sm:p-5 lg:p-8">
      <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-lg">
        <h2 className="text-lg font-bold">🎛️ Company Controls</h2>
        <p className="mt-1 text-sm text-slate-300">
          A company changes its own day-to-day settings itself. Here you can change any company's settings, set the standard for new companies, and lock a company so that only you can change them.
        </p>
      </div>

      <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-slate-800">Who can do what (parent and company)</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl bg-slate-900 p-4 text-slate-100">
            <div className="mb-2 font-bold">You — the platform owner (parent)</div>
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-slate-300">
              <li>The software itself: every feature, upgrade and new feature</li>
              <li>Plans, licences, payments and which modules each company has</li>
              <li>Any company's settings, and a lock so that only you can change them (this screen)</li>
              <li>Limits that cost the platform: AI practice tries per day, number of backups kept</li>
              <li>Master market data, themes, menus, legal documents, help articles, shop, website</li>
              <li>Creating and suspending companies; seeing every change in the audit log</li>
            </ul>
          </div>
          <div className="rounded-xl bg-emerald-50 p-4 text-emerald-950">
            <div className="mb-2 font-bold">A company (child)</div>
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-emerald-900">
              <li>Its own content: courses, projects, induction, quizzes, exams, scripts, videos</li>
              <li>Its own people: employees, branches, departments, roles and who has which role</li>
              <li>Its own data: attendance, progress, results, certificates, Calling App leads</li>
              <li>Its own look and wording: name, logo, colours, messages, music, backgrounds</li>
              <li>Its day-to-day settings: answer paper, live ranks, join mode, targets, induction rules (unless you lock them)</li>
              <li>Nothing about its plan, its modules or the software itself</li>
            </ul>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Every change to a feature setting, a company's modules or the master market data is written to the audit log with who made it and the before / after values.</p>
      </details>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="text-sm font-semibold text-slate-700">Company</label>
        <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value={TEMPLATE}>⭐ New companies (the standard they start with)</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.company_name} ({c.company_code})</option>)}
        </select>
        {isTemplate
          ? <span className="text-xs text-slate-500">Changes save at once and become the starting settings of every company created from now on. Companies that already exist are not changed (use "All companies" on a setting for that).</span>
          : company && <span className="text-xs text-slate-500">Changes save at once and apply to this company straight away.</span>}
      </div>

      {company && !isTemplate && !company.is_platform_operator && (
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${company.settings_locked ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">{company.settings_locked ? "🔒 Locked: only you can change this company's settings" : "This company changes its own day-to-day settings"}</div>
            <p className="text-xs text-slate-500">Lock it when a company must not change how its quizzes, tests or tracking work. Names, logos, wording and colours always stay theirs.</p>
          </div>
          <Toggle on={company.settings_locked === true} onChange={() => void toggleLock(!company.settings_locked)} />
        </div>
      )}

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />}

      {!loading && tables.map((t) => {
        const meta = TABLE_TITLES[t.table] ?? { title: labelOf(t.table), hint: "" };
        const isOpen = open === t.table;
        return (
          <section key={t.table} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => setOpen(isOpen ? null : t.table)} className="flex w-full items-center justify-between gap-3 p-4 text-left">
              <div>
                <h3 className="font-semibold text-slate-900">{meta.title}</h3>
                <p className="text-xs text-slate-500">{meta.hint} · {t.columns.length} settings</p>
              </div>
              <span className="text-slate-400">{isOpen ? "▲" : "▼"}</span>
            </button>
            {isOpen && (
              <div className="border-t border-slate-100 px-4 pb-3">
                {t.columns.length === 0 && <p className="py-3 text-sm text-slate-500">No feature settings here.</p>}
                {t.columns.map((c) => (
                  <Field key={c.name} col={c} value={t.values?.[c.name]} checks={t.checks} onSave={(v) => save(t.table, c.name, v)} onApplyAll={(v) => applyAll(t.table, c.name, v)} canApplyAll={!isTemplate} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default CompanyControls;
