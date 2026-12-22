// Kanban board: drag a card to another column (or use "Move to" on phones).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { getPipeline, listLeads, setStage } from '../../repositories/crm/crmRepository';
import type { CrmAccess, CrmLead, CrmOption, CrmPerson, CrmStage, PipelineColumn } from '../../types/crm';
import { PendingChip, ScoreChip } from './chips';
import LostForm from './LostForm';
import Modal from './Modal';
import { dateTime, errorBox, errorText, field, ghost, money, overdue, primary } from './ui';

const BATCH = 15;

interface Props {
  access: CrmAccess;
  people: CrmPerson[];
  stages: CrmStage[];
  options: CrmOption[];
  onOpenLead: (id: string) => void;
  version: number;
}

export default function Pipeline({ access, people, stages, options, onOpenLead, version }: Props) {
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
  const shown = useMemo(() => stages.filter((s) => s.active), [stages]);
  const owners = useMemo(() => (who ? [who] : null), [who]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const load = useCallback(async () => {
    try {
      const totals = await getPipeline(owners);
      const lists = await Promise.all(shown.filter((s) => totals[s.id]).map(async (s) => {
        const res = await listLeads(access.company_id, {
          search: '', stageId: s.id, source: '', owners, followUp: '', archived: false, sort: 'next_follow_up_at', page: 0, pageSize: limit[s.id] ?? BATCH,
        });
        return [s.id, res.rows] as const;
      }));
      setColumns(totals);
      setCards(Object.fromEntries(lists));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [access.company_id, owners, shown, limit]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, version]);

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
      {(isAdmin || access.has_team) && (
        <select className={`${field} !w-56`} aria-label="Whose pipeline" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Everyone</option>
          {people.filter((p) => p.crm_role).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      {error && <p className={errorBox}>{error}</p>}
      <DndContext sensors={sensors} onDragEnd={dropped} onDragCancel={() => setDragged(null)}
        onDragStart={(e) => setDragged(Object.values(cards).flat().find((l) => l.id === e.active.id) ?? null)}>
        <div className="flex snap-x gap-3 overflow-x-auto pb-3">
          {shown.map((stage) => (
            <Column key={stage.id} stage={stage} data={columns[stage.id]} share={all ? Math.round(((columns[stage.id]?.leads ?? 0) / all) * 100) : 0}>
              {(cards[stage.id] ?? []).map((lead) => (
                <Card key={lead.id} lead={lead} owner={people.find((p) => p.id === lead.owner_id)?.name ?? 'Unassigned'} stages={shown}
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
    <section ref={setNodeRef} className={`w-64 shrink-0 snap-start rounded-2xl border p-2 ${isOver ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-slate-100'}`}>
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

function Card({ lead, owner, stages, onOpen, onMove }: { lead: CrmLead; owner: string; stages: CrmStage[]; onOpen: () => void; onMove: (stageId: string) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id });
  return (
    <article ref={setNodeRef} {...listeners} {...attributes}
      className={`rounded-xl border bg-white p-2.5 shadow-sm ${isDragging ? 'border-dashed border-blue-500 opacity-50' : 'border-slate-200'}`}>
      <button type="button" className="block w-full truncate text-left text-sm font-semibold text-slate-900" onClick={onOpen}>{lead.name}</button>
      <p className="truncate text-xs text-slate-500">{[lead.project, lead.configuration].filter(Boolean).join(' - ') || lead.mobile}</p>
      <p className="text-xs text-slate-400">{owner}</p>
      <p className="my-0.5 flex flex-wrap gap-1"><ScoreChip score={lead.score} />{lead.lost_pending && <PendingChip />}</p>
      {lead.next_follow_up_at && <p className={`text-xs font-semibold ${overdue(lead.next_follow_up_at) ? 'text-red-600' : 'text-slate-600'}`}>{dateTime(lead.next_follow_up_at)}</p>}
      <select className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-1 py-1 text-xs text-slate-600" aria-label={`Move ${lead.name}`}
        value={lead.stage_id} onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => onMove(e.target.value)}>
        {stages.map((s) => <option key={s.id} value={s.id}>{s.id === lead.stage_id ? 'Move to...' : s.name}</option>)}
      </select>
    </article>
  );
}
