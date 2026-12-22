// Kanban board: drag a card to another column (or use "Move to" on phones). Search and filters narrow cards and totals alike.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { getPipeline, listLeads, setStage } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLead, CrmOption, CrmPerson, CrmSettings, CrmStage, LeadQuery, PipelineColumn } from '../../types/crm';
import { lastActivityText, replyDue } from '../../utils/crmSignals';
import { PendingChip, ScoreChip } from './chips';
import LeadForm from './LeadForm';
import LostForm from './LostForm';
import Modal from './Modal';
import ReplyBadge from './ReplyBadge';
import { card, dateTime, errorBox, errorText, field, ghost, money, overdue, primary, whatsappLink } from './ui';
import { useNow, useReplyHours } from './useLive';

const BATCH = 15;

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  settings: CrmSettings;
  onOpenLead: (id: string) => void;
  version: number;
}

export default function Pipeline({ access, people, stages, options, settings, onOpenLead, version }: Props) {
  const isAdmin = access.role === 'admin';
  const [who, setWho] = useState(isAdmin ? '' : access.employee_id);
  const [columns, setColumns] = useState<Record<string, PipelineColumn>>({});
  const [cards, setCards] = useState<Record<string, CrmLead[]>>({});
  const [limit, setLimit] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [reasonFor, setReasonFor] = useState<{ lead: CrmLead; stage: CrmStage } | null>(null);
  const [reason, setReason] = useState('');
  const [lostFor, setLostFor] = useState<CrmLead | null>(null);
  const [dragged, setDragged] = useState<CrmLead | null>(null);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [followUp, setFollowUp] = useState<LeadQuery['followUp']>('');
  const [showFilters, setShowFilters] = useState(false);
  const [adding, setAdding] = useState(false);
  const newest = useRef(0);
  const board = useRef<HTMLDivElement>(null);
  const now = useNow();
  const hours = useReplyHours(access.company_id);

  // wait for a short pause in typing before searching
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const shown = useMemo(() => stages.filter((s) => s.active), [stages]);
  const owners = useMemo(() => (who ? [who] : null), [who]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const load = useCallback(async () => {
    // an older, slower answer must not replace a newer one
    const mine = ++newest.current;
    try {
      const totals = await getPipeline(owners, { search, source, followUp });
      const lists = await Promise.all(shown.filter((s) => totals[s.id]).map(async (s) => {
        const res = await listLeads(access.company_id, {
          search, stageId: s.id, source, owners, followUp, archived: false, sort: 'next_follow_up_at', page: 0, pageSize: limit[s.id] ?? BATCH,
        });
        return [s.id, res.rows] as const;
      }));
      if (mine !== newest.current) return;
      setColumns(totals);
      setCards(Object.fromEntries(lists));
      setError('');
    } catch (e) {
      if (mine === newest.current) setError(errorText(e));
    }
  }, [access.company_id, owners, shown, limit, search, source, followUp]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, version]);

  const filtering = !!(search || source || followUp);
  const firstWithLeads = shown.find((s) => columns[s.id]?.leads)?.id;

  // when searching, bring the first column that has a match into view (on a phone only one column is visible)
  useEffect(() => {
    const box = board.current;
    const column = filtering && firstWithLeads ? box?.querySelector<HTMLElement>(`[data-stage="${firstWithLeads}"]`) : null;
    if (box && column) box.scrollTo({ left: column.offsetLeft - box.offsetLeft, behavior: 'smooth' });
  }, [filtering, firstWithLeads, search, source, followUp]);

  async function move(lead: CrmLead, stage: CrmStage, note = '') {
    setError('');
    try {
      await setStage(lead.id, stage.id, note);
      setReasonFor(null);
      setReason('');
      await load();
    } catch (e) {
      setReasonFor(null);
      setError(errorText(e));
    }
  }

  function request(lead: CrmLead, stageId: string) {
    const stage = shown.find((s) => s.id === stageId);
    if (!stage || stage.id === lead.stage_id) return;
    if (stage.outcome === 'lost' && !isAdmin) setLostFor(lead);
    else if (stage.outcome === 'lost' || stage.outcome === 'dropped') setReasonFor({ lead, stage });
    else void move(lead, stage);
  }

  function dropped(e: DragEndEvent) {
    setDragged(null);
    const lead = Object.values(cards).flat().find((l) => l.id === e.active.id);
    if (lead && e.over) request(lead, String(e.over.id));
  }

  const all = Object.values(columns).reduce((n, c) => n + c.leads, 0);

  return (
    <div className="space-y-3">
      <div className={`${card} grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]`}>
        <div className="flex gap-2">
          <input className={field} placeholder="Search name, mobile, lead ID, city, project" aria-label="Search leads" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="button" className={`${ghost} sm:hidden`} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>Filters</button>
        </div>
        {/* on phones the filters stay folded away so the board is visible at once */}
        <div className={`${showFilters ? 'grid gap-2' : 'hidden'} sm:contents`}>
          <select className={field} aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All sources</option>
            {options.filter((o) => o.kind === 'source').map((o) => <option key={o.id} value={o.label}>{o.label}</option>)}
          </select>
          <select className={field} aria-label="Follow-up" value={followUp} onChange={(e) => setFollowUp(e.target.value as LeadQuery['followUp'])}>
            <option value="">Any follow-up</option>
            <option value="overdue">Overdue follow-up</option>
            <option value="today">Follow-up today</option>
            <option value="none">No follow-up set</option>
          </select>
          {(isAdmin || access.has_team) && (
            <select className={field} aria-label="Whose pipeline" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {people.filter((p) => p.crm_role).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
        </div>
        {isAdmin && <button type="button" className={`${primary} whitespace-nowrap`} onClick={() => setAdding(true)}>+ New Lead</button>}
      </div>
      {error && <p className={errorBox}>{error}</p>}
      <DndContext sensors={sensors} onDragEnd={dropped} onDragCancel={() => setDragged(null)}
        onDragStart={(e) => setDragged(Object.values(cards).flat().find((l) => l.id === e.active.id) ?? null)}>
        {filtering && !all && <p className="mb-2 text-sm font-semibold text-slate-600">No leads match this search or filter.</p>}
        <div ref={board} className="flex snap-x gap-3 overflow-x-auto pb-3">
          {shown.map((stage) => (
            <Column key={stage.id} stage={stage} data={columns[stage.id]} share={all ? Math.round(((columns[stage.id]?.leads ?? 0) / all) * 100) : 0}>
              {(cards[stage.id] ?? []).map((lead) => (
                <Card key={lead.id} lead={lead} owner={people.find((p) => p.id === lead.owner_id)?.name ?? 'Unassigned'} stages={shown}
                  now={now} due={replyDue(lead, stage.outcome, hours)} countryCode={settings.country_code}
                  onOpen={() => onOpenLead(lead.id)} onMove={(id) => request(lead, id)} />
              ))}
              {(columns[stage.id]?.leads ?? 0) > (cards[stage.id]?.length ?? 0) && (
                <button type="button" className={`${ghost} w-full`} onClick={() => setLimit({ ...limit, [stage.id]: (limit[stage.id] ?? BATCH) + BATCH })}>Show more</button>
              )}
            </Column>
          ))}
        </div>
        {/* the copy that follows the finger, so it is not cut off by the column */}
        <DragOverlay dropAnimation={null}>
          {dragged && <div className="rounded-xl border border-blue-500 bg-white p-2.5 text-sm font-semibold text-slate-900 shadow-xl">{dragged.name}</div>}
        </DragOverlay>
      </DndContext>

      {adding && <LeadForm lead={null} options={options} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); void load(); onOpenLead(id); }} />}

      {lostFor && <LostForm lead={lostFor} options={options} onClose={() => setLostFor(null)} onSaved={() => { setLostFor(null); void load(); }} />}

      {reasonFor && (
        <Modal title={`Move to ${reasonFor.stage.name}`}>
          <input className={field} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className={ghost} onClick={() => { setReasonFor(null); setReason(''); }}>Cancel</button>
            <button type="button" className={primary} disabled={!reason.trim()} onClick={() => void move(reasonFor.lead, reasonFor.stage, reason)}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Column({ stage, data, share, children }: { stage: CrmStage; data?: PipelineColumn; share: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <section ref={setNodeRef} data-stage={stage.id} className={`w-64 shrink-0 snap-start rounded-2xl border p-2 ${isOver ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-slate-100'}`}>
      <header className="mb-2 rounded-xl border-t-4 bg-white p-2" style={{ borderTopColor: stage.colour }}>
        <p className="flex items-center justify-between text-sm font-bold text-slate-900">
          <span className="truncate">{stage.name}</span><span>{data?.leads ?? 0}</span>
        </p>
        <p className="text-xs text-slate-500">
          {data?.value ? `Value ${money(data.value)} - ` : ''}{share}% of leads
          {data?.overdue ? <span className="font-semibold text-red-600"> - {data.overdue} overdue</span> : null}
        </p>
      </header>
      <div className="max-h-[60vh] min-h-[4rem] space-y-2 overflow-y-auto">{children}</div>
    </section>
  );
}

interface CardProps {
  lead: CrmLead;
  owner: string;
  stages: CrmStage[];
  now: number;
  due: number | null;
  countryCode: string;
  onOpen: () => void;
  onMove: (stageId: string) => void;
}

// keeps a tap on a button or list inside the card from starting a drag
const noDrag = {
  onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onTouchStart: (e: React.SyntheticEvent) => e.stopPropagation(),
  onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation(),
};

function Card({ lead, owner, stages, now, due, countryCode, onOpen, onMove }: CardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id });
  return (
    <article ref={setNodeRef} {...listeners} {...attributes}
      className={`rounded-xl border bg-white p-2.5 shadow-sm ${isDragging ? 'border-dashed border-blue-500 opacity-50' : 'border-slate-200'}`}>
      <button type="button" className="block w-full truncate text-left text-sm font-semibold text-slate-900" onClick={onOpen}>{lead.name}</button>
      <p className="truncate text-xs text-slate-500">{[lead.project, lead.configuration].filter(Boolean).join(' - ') || lead.mobile}</p>
      <p className="text-xs text-slate-400">{owner}</p>
      <p className="my-0.5 flex flex-wrap gap-1"><ScoreChip score={lead.score} />{lead.lost_pending && <PendingChip />}</p>
      {lead.next_follow_up_at && <p className={`text-xs font-semibold ${overdue(lead.next_follow_up_at) ? 'text-red-600' : 'text-slate-600'}`}>Follow-up: {dateTime(lead.next_follow_up_at)}</p>}
      {due !== null && <p className="my-0.5"><ReplyBadge due={due} now={now} /></p>}
      <p className="text-xs text-slate-400">{lastActivityText(lead.last_activity_at, now)}</p>
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <a {...noDrag} className="rounded-md border border-blue-200 py-1 text-center text-xs font-semibold text-blue-700 hover:bg-blue-50" href={`tel:${lead.mobile}`} aria-label={`Call ${lead.name}`}>Call</a>
        <a {...noDrag} className="rounded-md border border-emerald-200 py-1 text-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50" href={whatsappLink(lead.mobile, countryCode)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${lead.name}`}>WhatsApp</a>
      </div>
      <select className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-1 py-1 text-xs text-slate-600" aria-label={`Move ${lead.name}`}
        value={lead.stage_id} {...noDrag}
        onChange={(e) => onMove(e.target.value)}>
        {stages.map((s) => <option key={s.id} value={s.id}>{s.id === lead.stage_id ? 'Move to...' : s.name}</option>)}
      </select>
    </article>
  );
}
