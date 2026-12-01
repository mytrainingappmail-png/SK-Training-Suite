// src/components/performanceTracker/SettingsTab.tsx
//
// Admin configuration: minimum criteria, scoring weights, leaderboard
// formula, reminder copy, sales teams (+ team leads), custom KPI fields,
// and champion category labels. Nothing here is hardcoded elsewhere in the
// module — every number, label, and message an admin might want to change
// lives on this one screen.

import { useEffect, useState } from 'react';
import { getCurrentUser } from '../../services/auth/session';
import {
  saveSettings, saveTeam, removeTeam, editTeam, assignEmployeeTeam,
  saveCustomField, removeCustomField,
  loadChampionCategories, editChampionCategory,
} from '../../services/performanceTracker/performanceTrackerService';
import type { Employee } from '../../types/employee';
import type { PtSettings, PtTeam, PtCustomField, PtLeaderboardFormula, PtChampionCategory } from '../../types/performanceTracker';
import { detailsConfig } from '../../utils/ptActivityDetails';
import { Card, SelectField, NumField, ptInputCls, employeeName } from './ptUi';
import OwnerLocked, { OwnerLockBadge } from "../shared/OwnerLocked";

const FORMULA_OPTIONS: { value: PtLeaderboardFormula; label: string }[] = [
  { value: 'achievement', label: 'Achievement % (Recommended)' },
  { value: 'score', label: 'Total Score Points' },
  { value: 'bookings', label: 'Bookings Generated' },
  { value: 'composite', label: 'Composite (60% Achievement + 40% Score)' },
];

// `locked`: a feature rule - shown, but only the platform owner can change it (Company Controls).
function SectionCard({ title, subtitle, children, locked }: { title: string; subtitle?: string; children: React.ReactNode; locked?: boolean }) {
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold text-slate-900">{title}{locked && <OwnerLockBadge className="ml-2 align-middle" />}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>}
      <div className="mt-4">{locked ? <OwnerLocked badge={false}>{children}</OwnerLocked> : children}</div>
    </Card>
  );
}

// A Min-Criteria field the admin can switch off entirely — the "delete a
// hardcoded field" control. Disabled state greys out the number (still
// shown, not lost) and the checkbox label doubles as the field name.
function CriteriaField({ label, enabled, onToggle, value, onChange }: {
  label: string; enabled: boolean; onToggle: (v: boolean) => void; value: number; onChange: (v: number) => void;
}) {
  return (
    <div className={enabled ? '' : 'opacity-50'}>
      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="h-3.5 w-3.5" />
        {label}
      </label>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        disabled={!enabled}
        className={`${ptInputCls} disabled:cursor-not-allowed`}
      />
    </div>
  );
}

export function SettingsTab({
  settings, onSettingsChange, teams, onTeamsChange, customFields, onCustomFieldsChange, employees, teamMap, onTeamMapChange,
}: {
  settings: PtSettings; onSettingsChange: (s: PtSettings) => void;
  teams: PtTeam[]; onTeamsChange: (t: PtTeam[]) => void;
  customFields: PtCustomField[]; onCustomFieldsChange: (f: PtCustomField[]) => void;
  employees: Employee[];
  teamMap: Record<string, string | null>; onTeamMapChange: (m: Record<string, string | null>) => void;
}) {
  const user = getCurrentUser();
  const [draft, setDraft] = useState(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [toast, setToast] = useState('');

  const [newTeamName, setNewTeamName] = useState('');
  const [savingTeam, setSavingTeam] = useState(false);

  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldMorning, setNewFieldMorning] = useState(true);
  const [newFieldEvening, setNewFieldEvening] = useState(true);
  const [newFieldScored, setNewFieldScored] = useState(false);
  const [newFieldWeight, setNewFieldWeight] = useState(1);
  const [newFieldMinThreshold, setNewFieldMinThreshold] = useState('');
  const [savingField, setSavingField] = useState(false);

  const [categories, setCategories] = useState<PtChampionCategory[]>([]);

  useEffect(() => { setDraft(settings); }, [settings]);
  useEffect(() => {
    if (!user?.companyId) return;
    loadChampionCategories(user.companyId).then(setCategories).catch(() => {});
  }, [user?.companyId]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }

  async function handleSaveSettings() {
    if (!user?.companyId) return;
    setSavingSettings(true);
    try {
      const saved = await saveSettings(user.companyId, draft);
      onSettingsChange(saved);
      showToast('Settings saved.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleAddTeam() {
    if (!user?.companyId || !newTeamName.trim()) return;
    setSavingTeam(true);
    try {
      const t = await saveTeam(user.companyId, newTeamName, null);
      onTeamsChange([...teams, t].sort((a, b) => a.name.localeCompare(b.name)));
      setNewTeamName('');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to add team.');
    } finally {
      setSavingTeam(false);
    }
  }

  async function handleDeleteTeam(id: string) {
    try {
      await removeTeam(id);
      onTeamsChange(teams.filter((t) => t.id !== id));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to delete team.');
    }
  }

  async function handleSetTeamLeader(teamId: string, leaderId: string) {
    try {
      await editTeam(teamId, { team_leader_employee_id: leaderId || null });
      onTeamsChange(teams.map((t) => (t.id === teamId ? { ...t, team_leader_employee_id: leaderId || null } : t)));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to set team leader.');
    }
  }

  async function handleAssignTeam(employeeId: string, teamId: string) {
    try {
      await assignEmployeeTeam(employeeId, teamId || null);
      onTeamMapChange({ ...teamMap, [employeeId]: teamId || null });
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to assign team.');
    }
  }

  async function handleAddField() {
    if (!user?.companyId || !newFieldLabel.trim()) return;
    setSavingField(true);
    try {
      const f = await saveCustomField(user.companyId, {
        field_key: newFieldLabel, label: newFieldLabel, applies_morning: newFieldMorning, applies_evening: newFieldEvening,
        counts_toward_score: newFieldScored,
        score_weight: newFieldScored ? newFieldWeight : 0,
        min_threshold: newFieldScored && newFieldMinThreshold.trim() !== '' ? Number(newFieldMinThreshold) : null,
      });
      onCustomFieldsChange([...customFields, f]);
      setNewFieldLabel('');
      setNewFieldScored(false);
      setNewFieldWeight(1);
      setNewFieldMinThreshold('');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to add field.');
    } finally {
      setSavingField(false);
    }
  }

  async function handleDeleteField(id: string) {
    try {
      await removeCustomField(id);
      onCustomFieldsChange(customFields.filter((f) => f.id !== id));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to remove field.');
    }
  }

  async function handleToggleCategory(id: string, is_active: boolean) {
    await editChampionCategory(id, { is_active });
    setCategories((cs) => cs.map((c) => (c.id === id ? { ...c, is_active } : c)));
  }

  async function handleRenameCategory(id: string, label: string) {
    await editChampionCategory(id, { label });
    setCategories((cs) => cs.map((c) => (c.id === id ? { ...c, label } : c)));
  }

  return (
    <div className="space-y-4">
      <SectionCard locked title="Minimum Daily Criteria" subtitle="An evening report only counts as 'criteria met' once every threshold below is reached. Untick a metric to stop tracking it entirely — it drops out of Score, Achievement %, and this check, and disappears from the Morning/Evening forms.">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <CriteriaField label="F2F" enabled={draft.f2f_enabled} onToggle={(v) => setDraft((d) => ({ ...d, f2f_enabled: v }))} value={draft.min_f2f} onChange={(v) => setDraft((d) => ({ ...d, min_f2f: v }))} />
          <CriteriaField label="Site Visits" enabled={draft.sv_enabled} onToggle={(v) => setDraft((d) => ({ ...d, sv_enabled: v }))} value={draft.min_sv} onChange={(v) => setDraft((d) => ({ ...d, min_sv: v }))} />
          <CriteriaField label="Revisits" enabled={draft.revisit_enabled} onToggle={(v) => setDraft((d) => ({ ...d, revisit_enabled: v }))} value={draft.min_revisit} onChange={(v) => setDraft((d) => ({ ...d, min_revisit: v }))} />
          <CriteriaField label="Calls" enabled={draft.calls_enabled} onToggle={(v) => setDraft((d) => ({ ...d, calls_enabled: v }))} value={draft.min_calls} onChange={(v) => setDraft((d) => ({ ...d, min_calls: v }))} />
          <CriteriaField label="Connected" enabled={draft.conn_enabled} onToggle={(v) => setDraft((d) => ({ ...d, conn_enabled: v }))} value={draft.min_conn} onChange={(v) => setDraft((d) => ({ ...d, min_conn: v }))} />
          <CriteriaField label="Talk (mins)" enabled={draft.talk_enabled} onToggle={(v) => setDraft((d) => ({ ...d, talk_enabled: v }))} value={draft.min_talk} onChange={(v) => setDraft((d) => ({ ...d, min_talk: v }))} />
        </div>
      </SectionCard>

      <SectionCard locked title="Scoring Weights" subtitle="Points awarded per unit of each activity — used to compute the daily Score.">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <NumField label="Points / F2F" value={draft.score_f2f} onChange={(v) => setDraft((d) => ({ ...d, score_f2f: v }))} />
          <NumField label="Points / Site Visit" value={draft.score_sv} onChange={(v) => setDraft((d) => ({ ...d, score_sv: v }))} />
          <NumField label="Points / Revisit" value={draft.score_revisit} onChange={(v) => setDraft((d) => ({ ...d, score_revisit: v }))} />
          <NumField label="Points / Booking" value={draft.score_booking} onChange={(v) => setDraft((d) => ({ ...d, score_booking: v }))} />
          <NumField label="Points / Connected Call" value={draft.score_conn} onChange={(v) => setDraft((d) => ({ ...d, score_conn: v }))} />
          <NumField label="Points / 5 min Talk" value={draft.score_talk_per5} onChange={(v) => setDraft((d) => ({ ...d, score_talk_per5: v }))} />
        </div>
      </SectionCard>

      <SectionCard locked title="Leaderboard">
        <div className="w-72"><SelectField label="Default Ranking Formula" value={draft.leaderboard_formula} onChange={(v) => setDraft((d) => ({ ...d, leaderboard_formula: v }))} options={FORMULA_OPTIONS} /></div>
      </SectionCard>

      <SectionCard title="Reminder Messages" subtitle="Shown to an employee when a manager sends a reminder from Morning Commit or Alerts — edit the wording to match your team's tone.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Morning Reminder — Title</label>
              <input value={draft.morning_reminder_title} onChange={(e) => setDraft((d) => ({ ...d, morning_reminder_title: e.target.value }))} className={ptInputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Evening Reminder — Title</label>
              <input value={draft.evening_reminder_title} onChange={(e) => setDraft((d) => ({ ...d, evening_reminder_title: e.target.value }))} className={ptInputCls} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Morning Reminder — Message</label>
              <textarea value={draft.morning_reminder_message} onChange={(e) => setDraft((d) => ({ ...d, morning_reminder_message: e.target.value }))} rows={2} className={`resize-none ${ptInputCls}`} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Evening Reminder — Message</label>
              <textarea value={draft.evening_reminder_message} onChange={(e) => setDraft((d) => ({ ...d, evening_reminder_message: e.target.value }))} rows={2} className={`resize-none ${ptInputCls}`} />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard locked title="Auto-Reminders" subtitle="No admin click needed — checked automatically the moment anyone opens Performance Tracker after the times below, once per day per employee. Each missing employee gets reminded, and so does their team leader (set under Sales Teams below).">
        <label className="mb-4 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={draft.auto_reminder_enabled} onChange={(e) => setDraft((d) => ({ ...d, auto_reminder_enabled: e.target.checked }))} />
          Automatically remind employees (and their team leader) who miss the deadline
        </label>
        {draft.auto_reminder_enabled && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Remind after (Morning Commitment)</label>
              <input type="time" value={draft.auto_reminder_morning_cutoff.slice(0, 5)} onChange={(e) => setDraft((d) => ({ ...d, auto_reminder_morning_cutoff: `${e.target.value}:00` }))} className={ptInputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Remind after (Evening Report)</label>
              <input type="time" value={draft.auto_reminder_evening_cutoff.slice(0, 5)} onChange={(e) => setDraft((d) => ({ ...d, auto_reminder_evening_cutoff: `${e.target.value}:00` }))} className={ptInputCls} />
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard locked title="Activity Details" subtitle="Behind the daily numbers, employees can write which project, what time, which client — plus a write-up for each meeting, the client behind each booking, and the data-calling prospects. Everything is optional for them; nothing blocks a submit. After they submit it is locked: only managers and admins can correct it (Reports tab).">
        {(() => {
          const dc = detailsConfig(draft);
          const row = (label: string, hint: string | null, checked: boolean, key: 'details_enabled' | 'details_ask_time' | 'details_ask_client' | 'details_ask_mobile' | 'details_ask_writeup' | 'details_use_projects') => (
            <label key={key} className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 h-3.5 w-3.5" checked={checked} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.checked }))} />
              <span>{label}{hint && <span className="block text-[11px] text-slate-500">{hint}</span>}</span>
            </label>
          );
          return (
            <div className="space-y-3">
              {row('Let employees add activity details', 'Switch off to hide every details box (the plain numbers keep working).', dc.enabled, 'details_enabled')}
              {dc.enabled && (
                <>
                  <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                    {row('Project picker', 'Offer the company Projects list (searchable by name, area or sector). They can still type any name.', dc.useProjects, 'details_use_projects')}
                    {row('Write-up box', 'A free text box for each meeting, booking and for data calling. Enter starts a new line.', dc.askWriteup, 'details_ask_writeup')}
                    {row('Time', null, dc.askTime, 'details_ask_time')}
                    {row('Client name', null, dc.askClient, 'details_ask_client')}
                    {row('Client mobile number', 'Optional field for the employee. Off by default.', dc.askMobile, 'details_ask_mobile')}
                  </div>
                  <div className="sm:max-w-sm">
                    <SelectField
                      label="Who can read other people's details?"
                      value={dc.visibility}
                      onChange={(v) => setDraft((d) => ({ ...d, details_visibility: v }))}
                      options={[
                        { value: 'managers', label: 'Managers and admins only (employees see their own)' },
                        { value: 'team', label: 'The whole team (shown as "Team activity today")' },
                      ]}
                    />
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </SectionCard>

      <div className="flex items-center gap-3">
        <button onClick={handleSaveSettings} disabled={savingSettings} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
          {savingSettings ? 'Saving…' : 'Save Settings'}
        </button>
        {toast && <span className="text-sm text-slate-600">{toast}</span>}
      </div>

      <SectionCard title="Sales Teams" subtitle="Group employees into teams for the Leaderboard and Team View — independent of Department. Each team can have a Team Leader.">
        <div className="mb-3 flex gap-2">
          <input value={newTeamName} onChange={(e) => setNewTeamName(e.target.value)} placeholder="New team name…" className={ptInputCls} />
          <button onClick={handleAddTeam} disabled={savingTeam || !newTeamName.trim()} className="flex-shrink-0 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">Add Team</button>
        </div>
        {teams.length > 0 && (
          <div className="mb-4 space-y-1.5">
            {teams.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-100 px-3 py-2">
                <span className="font-medium text-slate-800">{t.name}</span>
                <div className="ml-auto flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-600">Team Leader</label>
                  <select value={t.team_leader_employee_id ?? ''} onChange={(e) => handleSetTeamLeader(t.id, e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                    <option value="">Not set</option>
                    {employees.filter((e) => e.active && teamMap[e.id] === t.id).map((e) => <option key={e.id} value={e.id}>{employeeName(e)}</option>)}
                  </select>
                  <button onClick={() => handleDeleteTeam(t.id)} className="text-xs font-semibold text-red-500 hover:underline">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mb-2 text-xs font-semibold text-slate-600">Assign employees to a team</p>
        <div className="max-h-64 space-y-1.5 overflow-y-auto">
          {employees.filter((e) => e.active).map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2">
              <span className="text-sm text-slate-800">{employeeName(e)}</span>
              <select value={teamMap[e.id] ?? ''} onChange={(ev) => handleAssignTeam(e.id, ev.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                <option value="">No team</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Custom KPI Fields" subtitle="Add a genuinely new field of your own — the admin's 'add' for whatever isn't in the 6 built-in metrics above. Optionally make it count toward Score and the minimum-criteria check, exactly like a built-in one.">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-slate-600">Field Label</label>
            <input value={newFieldLabel} onChange={(e) => setNewFieldLabel(e.target.value)} placeholder="e.g. Site Photos Shared" className={ptInputCls} />
          </div>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-700"><input type="checkbox" checked={newFieldMorning} onChange={(e) => setNewFieldMorning(e.target.checked)} />Morning</label>
          <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-700"><input type="checkbox" checked={newFieldEvening} onChange={(e) => setNewFieldEvening(e.target.checked)} />Evening</label>
        </div>
        <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={newFieldScored} onChange={(e) => setNewFieldScored(e.target.checked)} />
            Count toward Score &amp; minimum-criteria (like a built-in metric)
          </label>
          {newFieldScored && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Points / unit</label>
                <input type="number" value={newFieldWeight} onChange={(e) => setNewFieldWeight(Number(e.target.value))} className={`${ptInputCls} w-28`} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Min required (optional)</label>
                <input type="number" value={newFieldMinThreshold} onChange={(e) => setNewFieldMinThreshold(e.target.value)} placeholder="—" className={`${ptInputCls} w-28`} />
              </div>
            </>
          )}
          <button onClick={handleAddField} disabled={savingField || !newFieldLabel.trim()} className="flex-shrink-0 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">Add Field</button>
        </div>
        <div className="space-y-1.5">
          {customFields.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm">
              <span className="text-slate-800">
                {f.label} <span className="text-xs text-slate-600">({[f.applies_morning && 'Morning', f.applies_evening && 'Evening'].filter(Boolean).join(', ')})</span>
                {f.counts_toward_score && (
                  <span className="ml-2 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Scored — {f.score_weight} pt/unit{f.min_threshold != null ? `, min ${f.min_threshold}` : ''}
                  </span>
                )}
              </span>
              <button onClick={() => handleDeleteField(f.id)} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>
            </div>
          ))}
          {customFields.length === 0 && <p className="text-xs text-slate-600">No custom fields yet.</p>}
        </div>
      </SectionCard>

      <SectionCard title="Champion Categories" subtitle="Labels shown on the Leaderboard's 'Champions' banner — turn off any you don't want to track.">
        <div className="space-y-1.5">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-lg border border-slate-100 px-3 py-2">
              <input value={c.label} onChange={(e) => handleRenameCategory(c.id, e.target.value)} className="flex-1 rounded-lg bg-slate-50 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-emerald-400/40" />
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" checked={c.is_active} onChange={(e) => handleToggleCategory(c.id, e.target.checked)} />Active
              </label>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
