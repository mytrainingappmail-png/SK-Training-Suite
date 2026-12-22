import { useCallback, useEffect, useState } from 'react';
import { addNote, archiveLead, assignLeads, getLead, listHistory, listLostRequests, listNotes, setFollowUp, setStage } from '../../repositories/crm/crmRepository';
import { LEAD_COLUMNS } from '../../utils/crmImport';
import type { CrmAccess, CrmHistory, CrmLead, CrmLostRequest, CrmNote, CrmOption, CrmPerson, CrmSettings, CrmStage, NoteKind } from '../../types/crm';
import Documents from './Documents';
import LeadForm from './LeadForm';
import LostCard from './LostCard';
import LostForm from './LostForm';
import NoteItem from './NoteItem';
import ScoreCard from './ScoreCard';
import LeadWork from './LeadWork';
import { budget, card, dateTime, errorBox, errorText, field, ghost, label, localInput, overdue, primary, whatsappLink } from './ui';

const NOTE_KINDS: { value: NoteKind; label: string }[] = [
  { value: 'general', label: 'Note' },
  { value: 'conversation', label: 'Customer conversation' },
  { value: 'meeting', label: 'Meeting summary' },
  { value: 'site_visit', label: 'Site visit feedback' },
  { value: 'negotiation', label: 'Negotiation note' },
  { value: 'tl_remark', label: 'Team leader remark' },
  { value: 'admin_remark', label: 'Admin remark' },
];

const ACTIONS: Record<CrmHistory['action'], string> = {
  created: 'Lead created', assigned: 'Assigned', stage: 'Stage changed', edited: 'Details edited',
  follow_up: 'Follow-up', archived: 'Archived', restored: 'Restored', lost_requested: 'Closed Lost requested',
  lost_approved: 'Closed Lost approved', lost_rejected: 'Closed Lost rejected', note_edited: 'Note edited', document: 'Document added',
};

interface Props {
  leadId: string;
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
  onClose: () => void;
  onChanged: () => void;
}

export default function LeadDetail({ leadId, access, people, stages, options, settings, onClose, onChanged }: Props) {
  const [lead, setLead] = useState<CrmLead | null>(null);
  const [history, setHistory] = useState<CrmHistory[]>([]);
  const [notes, setNotes] = useState<CrmNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [stageChoice, setStageChoice] = useState('');
  const [stageNote, setStageNote] = useState('');
  const [followAt, setFollowAt] = useState('');
  const [followNote, setFollowNote] = useState('');
  const [noteKind, setNoteKind] = useState<NoteKind>('general');
  const [noteText, setNoteText] = useState('');
  const [owner, setOwner] = useState('');
  const [archiveReason, setArchiveReason] = useState('');
  const [requests, setRequests] = useState<CrmLostRequest[]>([]);
  const [askLost, setAskLost] = useState(false);

  const load = useCallback(async () => {
    try {
      const [l, h, n, r] = await Promise.all([getLead(leadId), listHistory(leadId), listNotes(leadId), listLostRequests(access.company_id, { leadId })]);
      setRequests(r);
      setLead(l);
      setHistory(h);
      setNotes(n);
      setStageChoice(l?.stage_id ?? '');
      setFollowAt(localInput(l?.next_follow_up_at ?? null));
      setOwner(l?.owner_id ?? '');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoaded(true);
    }
  }, [leadId, access.company_id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await action();
      after?.();
      onChanged();
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const person = (id: string | null) => people.find((p) => p.id === id);
  const nameOf = (id: string | null) => (id ? person(id)?.name ?? (id === access.employee_id ? 'You' : 'Someone') : 'System');
  const isAdmin = access.role === 'admin';
  const canAssign = isAdmin || (access.has_team && settings.team_leader_can_reassign);
  const assignable = people.filter((p) => p.crm_role);
  const chosenStage = stages.find((s) => s.id === stageChoice);
  const currentStage = stages.find((s) => s.id === lead?.stage_id);
  const needsReason = chosenStage?.outcome === 'lost' || chosenStage?.outcome === 'dropped';
  const asksApproval = chosenStage?.outcome === 'lost' && !isAdmin;
  const stageFrozen = !!lead?.archived_at || !!lead?.lost_pending || (currentStage?.outcome === 'lost' && !isAdmin);
  const noteKinds = NOTE_KINDS.filter((k) =>
    (k.value !== 'admin_remark' || isAdmin) && (k.value !== 'tl_remark' || isAdmin || (access.has_team && lead?.owner_id !== access.employee_id)));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50" onClick={onClose}>
      <aside className="h-full w-full max-w-2xl overflow-y-auto bg-slate-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-start gap-3 bg-slate-900 p-4 text-white">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-400">{lead?.lead_no}</p>
            <h3 className="truncate text-lg font-bold">{lead?.name ?? (loaded ? 'Lead not available' : 'Loading...')}</h3>
            {currentStage && (
              <span className="mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: currentStage.colour }}>{currentStage.name}</span>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-semibold hover:bg-slate-800">Close</button>
        </div>

        {lead && (
          <div className="space-y-4 p-4">
            {error && <p className={errorBox}>{error}</p>}

            <div className="grid grid-cols-3 gap-2">
              <a className={`${primary} text-center`} href={`tel:${lead.mobile}`}>Call</a>
              <a className="rounded-lg bg-emerald-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-emerald-700" href={whatsappLink(lead.mobile, settings.country_code)} target="_blank" rel="noreferrer">WhatsApp</a>
              {lead.email
                ? <a className={`${ghost} text-center`} href={`mailto:${lead.email}`}>Email</a>
                : <span className={`${ghost} cursor-not-allowed text-center opacity-50`} title="No email on this lead">Email</span>}
            </div>

            {lead.archived_at && <p className={errorBox}>This lead is archived.</p>}

            {requests.some((r) => r.status === 'pending') && (
              <ul>{requests.filter((r) => r.status === 'pending').map((r) => (
                <LostCard key={r.id} request={r} access={access} people={people} ownerId={lead.owner_id} onChanged={() => { void load(); onChanged(); }} />
              ))}</ul>
            )}

            <ScoreCard lead={lead} stage={currentStage} />

            <section className={card}>
              <span className={label}>Sales stage</span>
              <select className={field} value={stageChoice} disabled={stageFrozen} onChange={(e) => setStageChoice(e.target.value)}>
                {stages.filter((s) => s.active || s.id === lead.stage_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {stageChoice !== lead.stage_id && asksApproval && (
                <p className="mt-2 text-sm text-slate-600">Closing a lead as lost needs your team leader's approval. Use the button below.</p>
              )}
              {stageChoice !== lead.stage_id && !asksApproval && (
                <div className="mt-2 space-y-2">
                  <input className={field} placeholder={needsReason ? 'Reason (required)' : 'Comment (optional)'} value={stageNote} onChange={(e) => setStageNote(e.target.value)} />
                  <button type="button" className={primary} disabled={busy || (needsReason && !stageNote.trim())} onClick={() => run(() => setStage(lead.id, stageChoice, stageNote), () => setStageNote(''))}>Save stage</button>
                </div>
              )}
              {lead.lost_pending && <p className="mt-2 text-sm font-semibold text-amber-700">Waiting for team leader approval. The stage is locked until then.</p>}
              {currentStage?.outcome === 'open' && !lead.lost_pending && !lead.archived_at && (
                <button type="button" className="mt-2 text-sm font-semibold text-red-600" onClick={() => setAskLost(true)}>Request Closed Lost</button>
              )}
            </section>

            <section className={card}>
              <span className={label}>Next follow-up</span>
              {lead.next_follow_up_at && (
                <p className={`mb-2 text-sm font-semibold ${overdue(lead.next_follow_up_at) ? 'text-red-600' : 'text-slate-800'}`}>
                  {dateTime(lead.next_follow_up_at)}{overdue(lead.next_follow_up_at) ? ' - overdue' : ''}
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <input type="datetime-local" className={field} value={followAt} onChange={(e) => setFollowAt(e.target.value)} />
                <input className={field} placeholder="What to do next" value={followNote} onChange={(e) => setFollowNote(e.target.value)} />
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" className={primary} disabled={busy || !followAt || !!lead.archived_at}
                  onClick={() => run(() => setFollowUp(lead.id, new Date(followAt).toISOString(), followNote), () => setFollowNote(''))}>Save follow-up</button>
                {lead.next_follow_up_at && (
                  <button type="button" className={ghost} disabled={busy} onClick={() => run(() => setFollowUp(lead.id, null, followNote), () => setFollowNote(''))}>Mark done</button>
                )}
              </div>
            </section>

            <LeadWork key={lead.stage_id + String(lead.next_follow_up_at)} lead={lead} access={access} people={people} options={options} onChanged={() => { void load(); onChanged(); }} />

            <section className={card}>
              <span className={label}>Notes and remarks</span>
              <div className="space-y-2">
                <select className={field} value={noteKind} onChange={(e) => setNoteKind(e.target.value as NoteKind)}>
                  {noteKinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                <textarea className={field} rows={3} placeholder="What happened, what the customer said..." value={noteText} onChange={(e) => setNoteText(e.target.value)} />
                <button type="button" className={primary} disabled={busy || !noteText.trim()} onClick={() => run(() => addNote(lead.id, noteKind, noteText), () => setNoteText(''))}>Add note</button>
              </div>
              <ul className="mt-3 space-y-2">
                {notes.map((n) => (
                  <NoteItem key={n.id + n.body} note={n} kind={NOTE_KINDS.find((k) => k.value === n.kind)?.label ?? 'Note'} author={nameOf(n.author_id)}
                    mine={n.author_id === access.employee_id} onSaved={() => void load()} />
                ))}
              </ul>
            </section>

            <Documents companyId={access.company_id} leadId={lead.id} locked={!!lead.archived_at} />

            {requests.some((r) => r.status !== 'pending') && (
              <section className={card}>
                <span className={label}>Earlier Closed Lost requests</span>
                <ul className="space-y-2">{requests.filter((r) => r.status !== 'pending').map((r) => (
                  <LostCard key={r.id} request={r} access={access} people={people} ownerId={lead.owner_id} onChanged={() => void load()} />
                ))}</ul>
              </section>
            )}

            <section className={card}>
              <div className="mb-2 flex items-center justify-between">
                <span className={label}>Lead details</span>
                <button type="button" className={ghost} onClick={() => setEditing(true)}>Edit details</button>
              </div>
              <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                <Detail term="Assigned to" value={lead.owner_id ? nameOf(lead.owner_id) : 'Unassigned'} />
                <Detail term="Team leader" value={person(lead.owner_id)?.manager_name ?? ''} />
                <Detail term="Branch" value={person(lead.owner_id)?.branch_name ?? ''} />
                <Detail term="Assigned on" value={dateTime(lead.assigned_at)} />
                <Detail term="Created on" value={dateTime(lead.created_at)} />
                <Detail term="Budget" value={budget(lead.budget_min, lead.budget_max)} />
                {LEAD_COLUMNS.filter((c) => c.key !== 'budget_min' && c.key !== 'budget_max' && c.key !== 'name').map((c) => (
                  <Detail key={c.key} term={c.label} value={String(lead[c.key as keyof CrmLead] ?? '')} />
                ))}
              </dl>
            </section>

            {canAssign && !lead.archived_at && (
              <section className={card}>
                <span className={label}>{lead.owner_id ? 'Reassign' : 'Assign'}</span>
                <div className="flex gap-2">
                  <select className={field} value={owner} onChange={(e) => setOwner(e.target.value)}>
                    {(isAdmin || !owner) && <option value="">Unassigned</option>}
                    {assignable.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                  </select>
                  <button type="button" className={primary} disabled={busy || owner === (lead.owner_id ?? '')}
                    onClick={() => run(() => assignLeads([lead.id], owner ? [owner] : []))}>Assign</button>
                </div>
              </section>
            )}

            <section className={card}>
              <span className={label}>History</span>
              <ol className="space-y-2 border-l-2 border-slate-200 pl-3">
                {history.map((h) => (
                  <li key={h.id} className="text-sm">
                    <p className="font-semibold text-slate-800">
                      {ACTIONS[h.action]}
                      {h.from_value && h.to_value ? `: ${h.from_value} → ${h.to_value}` : h.to_value ? `: ${h.to_value}` : ''}
                    </p>
                    {h.note && <p className="break-words text-slate-600">{h.note}</p>}
                    <p className="text-xs text-slate-400">{nameOf(h.by_id)} - {dateTime(h.at)}</p>
                  </li>
                ))}
              </ol>
            </section>

            {isAdmin && (
              <section className={card}>
                <span className={label}>{lead.archived_at ? 'Bring back' : 'Archive'}</span>
                <p className="mb-2 text-sm text-slate-500">Leads are never deleted. An archived lead keeps its notes and history.</p>
                <div className="flex gap-2">
                  {!lead.archived_at && <input className={field} placeholder="Reason (required)" value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} />}
                  <button type="button" className={`${ghost} whitespace-nowrap`} disabled={busy || (!lead.archived_at && !archiveReason.trim())}
                    onClick={() => run(() => archiveLead(lead.id, !lead.archived_at, archiveReason), () => setArchiveReason(''))}>
                    {lead.archived_at ? 'Restore lead' : 'Move to archive'}
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </aside>

      {askLost && lead && (
        <div onClick={(e) => e.stopPropagation()}>
          <LostForm lead={lead} options={options} onClose={() => setAskLost(false)} onSaved={() => { setAskLost(false); onChanged(); void load(); }} />
        </div>
      )}

      {editing && lead && (
        <div onClick={(e) => e.stopPropagation()}>
          <LeadForm lead={lead} options={options} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); void load(); }} />
        </div>
      )}
    </div>
  );
}

function Detail({ term, value }: { term: string; value: string }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-400">{term}</dt>
      <dd className="break-words font-medium text-slate-800">{value}</dd>
    </div>
  );
}
