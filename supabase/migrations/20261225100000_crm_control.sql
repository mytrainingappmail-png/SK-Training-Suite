-- Lead CRM, phase 3: Closed Lost approval, lead score, automation rules, auto-assign, documents, note editing.
-- Touches only crm_* objects and its own storage bucket.

alter table public.crm_leads add column if not exists score int not null default 0;
alter table public.crm_leads add column if not exists lost_pending boolean not null default false;
alter table public.crm_leads add column if not exists last_activity_at timestamptz;
alter table public.crm_leads add column if not exists inactive_flagged_at timestamptz;
alter table public.crm_leads add column if not exists untouched_alerted_at timestamptz;
alter table public.crm_leads add column if not exists high_intent_alerted_at timestamptz;
alter table public.crm_settings add column if not exists score_weights jsonb not null default
  '{"budget":15,"engagement":15,"buying":15,"response":10,"timeline":15,"meeting":10,"visit":15,"followup":5}';
alter table public.crm_settings add column if not exists auto_assign_ids uuid[] not null default '{}';
alter table public.crm_settings add column if not exists auto_assign_next int not null default 0;

create table if not exists public.crm_automation_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null check (code in ('new_assigned', 'reassigned', 'untouched_sla', 'followup_overdue', 'high_intent', 'visit_reminder',
    'visit_feedback', 'negotiation', 'lost_request', 'inactive')),
  active boolean not null default true,
  hours int check (hours between 1 and 2160),
  unique (company_id, code)
);

create table if not exists public.crm_lost_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  requested_by uuid references public.employees(id) on delete set null,
  requested_at timestamptz not null default now(),
  reason text not null,
  employee_remarks text not null,
  customer_feedback text not null,
  competitor text,
  last_interaction_date date not null,
  final_follow_up text not null,
  previous_stage text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  tl_remarks text,
  decided_by uuid references public.employees(id) on delete set null,
  decided_at timestamptz,
  final_stage text
);
create unique index if not exists crm_lost_one_pending on public.crm_lost_requests (lead_id) where status = 'pending';
create index if not exists crm_lost_company on public.crm_lost_requests (company_id, status, requested_at desc);

create table if not exists public.crm_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  name text not null,
  path text not null unique,
  size_bytes bigint not null default 0,
  uploaded_by uuid references public.employees(id) on delete set null,
  uploaded_at timestamptz not null default now()
);
create index if not exists crm_documents_lead on public.crm_documents (lead_id, uploaded_at desc);

do $$
declare t text;
begin
  foreach t in array array['crm_automation_rules', 'crm_lost_requests', 'crm_documents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
  end loop;
end $$;
create policy crm_automation_rules_select on public.crm_automation_rules for select to authenticated using (company_id = (select crm_company()));
create policy crm_lost_requests_select on public.crm_lost_requests for select to authenticated
  using (company_id = (select crm_company()) and exists (select 1 from crm_leads l where l.id = lead_id));
create policy crm_documents_select on public.crm_documents for select to authenticated
  using (company_id = (select crm_company()) and exists (select 1 from crm_leads l where l.id = lead_id));

-- (objects.name is spelled out because crm_leads has a name column too.)
-- files: company/lead/file. Readable and addable only by someone who can see that lead; never changed or removed from the app.
insert into storage.buckets (id, name, public, file_size_limit) values ('crm-documents', 'crm-documents', false, 10485760)
on conflict (id) do nothing;
drop policy if exists crm_documents_read on storage.objects;
create policy crm_documents_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-documents' and (storage.foldername(name))[1] = (select public.crm_company())::text
    and exists (select 1 from public.crm_leads l where l.id::text = (storage.foldername(objects.name))[2]));
drop policy if exists crm_documents_add on storage.objects;
create policy crm_documents_add on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-documents' and (storage.foldername(name))[1] = (select public.crm_company())::text
    and exists (select 1 from public.crm_leads l where l.id::text = (storage.foldername(objects.name))[2]));

-- ── Internal helpers ──────────────────────────────────────────────────────
create or replace function public._crm_rule(p_company uuid, p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from crm_automation_rules where company_id = p_company and code = p_code), true);
$$;

create or replace function public._crm_rule_hours(p_company uuid, p_code text, p_default int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select hours from crm_automation_rules where company_id = p_company and code = p_code), p_default);
$$;

-- the person this employee reports to, if that person uses the CRM
create or replace function public._crm_leader(p_company uuid, p_employee uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select e.reporting_manager from employees e
  where e.id = p_employee and e.company_id = p_company and e.reporting_manager is not null and _crm_assignable(p_company, e.reporting_manager);
$$;

-- the team leader, or every CRM admin when there is no team leader
create or replace function public._crm_tell_leader(p_company uuid, p_employee uuid, p_lead uuid, p_kind text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare v_leader uuid := _crm_leader(p_company, p_employee);
begin
  if v_leader is not null then
    perform _crm_notify(p_company, v_leader, p_lead, p_kind, p_title, p_body);
    return;
  end if;
  insert into crm_notifications (company_id, employee_id, lead_id, kind, title, body)
  select p_company, x.id, p_lead, p_kind, p_title, p_body from (
    select employee_id as id from crm_members where company_id = p_company and active and crm_role = 'admin'
    union
    select er.employee_id from employee_roles er join roles r on r.id = er.role_id and r.company_id = p_company
      join employees e on e.id = er.employee_id and coalesce(e.active, true)
    where er.active and r.role_code = 'SUPER_ADMIN') x
  where x.id is distinct from p_employee;
end $$;

-- score 0-100 from eight things, each weighted as the company likes
create or replace function public._crm_score(p_lead uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  l crm_leads; w jsonb; st crm_stages; v_total numeric; v_sum numeric := 0; v_f numeric; v_first timestamptz; v_n int;
begin
  select * into l from crm_leads where id = p_lead;
  if not found then return 0; end if;
  select score_weights into w from crm_settings where company_id = l.company_id;
  if w is null then return l.score; end if;
  select * into st from crm_stages where id = l.stage_id;
  select coalesce(sum(greatest(value::numeric, 0)), 0) into v_total from jsonb_each_text(w);
  if v_total = 0 then return 0; end if;

  -- budget known
  if l.budget_min is not null or l.budget_max is not null then v_sum := v_sum + coalesce((w->>'budget')::numeric, 0); end if;
  -- engagement: five activities in 30 days is full marks
  select count(*) into v_n from crm_activities where lead_id = l.id and happened_at > now() - interval '30 days';
  v_sum := v_sum + coalesce((w->>'engagement')::numeric, 0) * least(v_n / 5.0, 1);
  -- buying signals from how far the lead has come
  v_f := case when st.code in ('negotiation', 'booking', 'won', 'site_visit_done', 'revisit', 'revisit_done') then 1
              when st.code in ('qualified', 'f2f', 'vc', 'site_visit') then 0.5 else 0 end;
  v_sum := v_sum + coalesce((w->>'buying')::numeric, 0) * v_f;
  -- response time: first activity after the lead was given out
  select min(happened_at) into v_first from crm_activities where lead_id = l.id;
  v_f := case when v_first is null then 0
              when v_first - coalesce(l.assigned_at, l.created_at) <= interval '1 hour' then 1
              when v_first - coalesce(l.assigned_at, l.created_at) <= interval '1 day' then 0.6 else 0.2 end;
  v_sum := v_sum + coalesce((w->>'response')::numeric, 0) * v_f;
  -- purchase timeline: the first choice in the company's list is the most urgent
  select 1 - (o.n - 1)::numeric / o.total into v_f
  from (select label, row_number() over (order by sort, label) as n, count(*) over () as total from crm_options
        where company_id = l.company_id and kind = 'timeline' and active) o
  where o.label = l.timeline;
  v_sum := v_sum + coalesce((w->>'timeline')::numeric, 0) * coalesce(v_f, 0);
  -- meetings and visits: done is full marks, scheduled is half
  select case when bool_or(status = 'completed') then 1 when bool_or(status in ('pending', 'in_progress')) then 0.5 else 0 end into v_f
  from crm_tasks where lead_id = l.id and type in ('f2f', 'vc');
  v_sum := v_sum + coalesce((w->>'meeting')::numeric, 0) * coalesce(v_f, 0);
  select case when bool_or(status = 'completed') then 1 when bool_or(status in ('pending', 'in_progress')) then 0.5 else 0 end into v_f
  from crm_tasks where lead_id = l.id and type in ('site_visit', 'revisit');
  v_sum := v_sum + coalesce((w->>'visit')::numeric, 0) * coalesce(v_f, 0);
  -- follow-up behaviour
  v_f := case when l.next_follow_up_at is null then 0 when l.next_follow_up_at >= now() then 1 else 0.2 end;
  v_sum := v_sum + coalesce((w->>'followup')::numeric, 0) * v_f;

  return case when st.outcome in ('lost', 'dropped') then 0 else round(v_sum * 100 / v_total) end;
end $$;

create or replace function public._crm_rescore(p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_score int := _crm_score(p_lead); l crm_leads;
begin
  update crm_leads set score = v_score where id = p_lead and score is distinct from v_score returning * into l;
  if l.id is not null and v_score >= 80 and l.high_intent_alerted_at is null and l.owner_id is not null and _crm_rule(l.company_id, 'high_intent') then
    update crm_leads set high_intent_alerted_at = now() where id = l.id;
    perform _crm_tell_leader(l.company_id, l.owner_id, l.id, 'high_intent', 'High intent lead', l.name || ' (' || l.lead_no || ') scored ' || v_score);
  end if;
end $$;

create or replace function public._crm_on_lead_scored() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  perform _crm_rescore(new.id);
  if tg_op = 'UPDATE' and new.stage_id is distinct from old.stage_id and new.owner_id is not null then
    select code into v_code from crm_stages where id = new.stage_id;
    if v_code = 'negotiation' and _crm_rule(new.company_id, 'negotiation') then
      perform _crm_tell_leader(new.company_id, new.owner_id, new.id, 'negotiation', 'Lead in negotiation', new.name || ' (' || new.lead_no || ')');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists crm_leads_score on public.crm_leads;
create trigger crm_leads_score after insert or update of budget_min, budget_max, timeline, stage_id, next_follow_up_at, assigned_at on public.crm_leads
  for each row execute function public._crm_on_lead_scored();

create or replace function public._crm_on_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update crm_leads set last_activity_at = greatest(coalesce(last_activity_at, new.happened_at), new.happened_at), inactive_flagged_at = null where id = new.lead_id;
  perform _crm_rescore(new.lead_id);
  return null;
end $$;
drop trigger if exists crm_activities_after on public.crm_activities;
create trigger crm_activities_after after insert on public.crm_activities for each row execute function public._crm_on_activity();

create or replace function public._crm_on_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status = 'completed' and old.status <> 'completed' and new.type in ('site_visit', 'revisit')
     and _crm_rule(new.company_id, 'visit_feedback') then
    insert into crm_tasks (company_id, lead_id, assignee_id, type, title, due_at, created_by)
    values (new.company_id, new.lead_id, new.assignee_id, 'custom', 'Take customer feedback on the visit', now() + interval '1 day', new.completed_by);
  end if;
  perform _crm_rescore(new.lead_id);
  return null;
end $$;
drop trigger if exists crm_tasks_after on public.crm_tasks;
create trigger crm_tasks_after after insert or update of status on public.crm_tasks for each row execute function public._crm_on_task();

create or replace function public._crm_on_owner_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if new.owner_id is distinct from old.owner_id then new.untouched_alerted_at := null; end if;
  if new.owner_id is null or new.owner_id is not distinct from old.owner_id or new.owner_id is not distinct from crm_employee_id()
     or not _crm_rule(new.company_id, case when old.owner_id is null then 'new_assigned' else 'reassigned' end) then
    return new;
  end if;
  select id into v_id from crm_notifications
  where employee_id = new.owner_id and company_id = new.company_id and kind = 'assigned' and read_at is null and created_at > now() - interval '10 minutes'
  order by created_at desc limit 1;
  if v_id is null then
    perform _crm_notify(new.company_id, new.owner_id, new.id, 'assigned', 'New lead assigned to you', new.name || ' (' || new.lead_no || ')');
  else
    update crm_notifications set times = times + 1, lead_id = null, title = (times + 1) || ' new leads assigned to you', body = null where id = v_id;
  end if;
  return new;
end $$;
-- it now also clears a flag on the row, so it has to run before the change is written
drop trigger if exists crm_leads_owner_alert on public.crm_leads;
create trigger crm_leads_owner_alert before update of owner_id on public.crm_leads for each row execute function public._crm_on_owner_change();

create or replace function public._crm_auto_assign(p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads; s crm_settings; v_ids uuid[]; v_to uuid;
begin
  select * into l from crm_leads where id = p_lead;
  if l.id is null or l.owner_id is not null then return; end if;
  select * into s from crm_settings where company_id = l.company_id for update;
  select array_agg(x) into v_ids from unnest(s.auto_assign_ids) x where _crm_assignable(l.company_id, x);
  if coalesce(array_length(v_ids, 1), 0) = 0 then return; end if;
  v_to := v_ids[(s.auto_assign_next % array_length(v_ids, 1)) + 1];
  update crm_settings set auto_assign_next = auto_assign_next + 1 where company_id = l.company_id;
  update crm_leads set owner_id = v_to, assigned_at = now() where id = l.id;
  perform _crm_history(l, 'assigned', 'Unassigned', _crm_person(v_to), 'Assigned automatically');
end $$;

create or replace function public._crm_run_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  with due as (
    update crm_tasks t set reminded_at = now()
    where t.status in ('pending', 'in_progress') and t.reminded_at is null and t.due_at - make_interval(mins => t.remind_minutes) <= now()
      and t.due_at > now() - interval '1 day' and current_company_module_enabled(t.company_id, 'crm')
      and (t.type not in ('f2f', 'vc', 'site_visit', 'revisit') or _crm_rule(t.company_id, 'visit_reminder'))
    returning t.*)
  insert into crm_notifications (company_id, employee_id, lead_id, kind, title, body)
  select company_id, assignee_id, lead_id, 'reminder', 'Reminder: ' || title, to_char(due_at at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')
  from due where assignee_id is not null;

  with late as (
    update crm_tasks t set overdue_alerted_at = now()
    where t.status in ('pending', 'in_progress') and t.overdue_alerted_at is null and t.due_at < now() - interval '15 minutes'
      and t.due_at > now() - interval '7 days' and current_company_module_enabled(t.company_id, 'crm')
    returning t.*)
  insert into crm_notifications (company_id, employee_id, lead_id, kind, title, body)
  select company_id, assignee_id, lead_id, 'overdue', 'Overdue: ' || title, to_char(due_at at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')
  from late where assignee_id is not null;

  with due as (
    update crm_leads x set follow_up_alerted_at = now()
    where x.archived_at is null and x.follow_up_alerted_at is null and x.next_follow_up_at <= now()
      and x.next_follow_up_at > now() - interval '7 days' and current_company_module_enabled(x.company_id, 'crm')
      and _crm_rule(x.company_id, 'followup_overdue')
    returning x.*)
  insert into crm_notifications (company_id, employee_id, lead_id, kind, title, body)
  select company_id, owner_id, id, 'follow_up', 'Follow-up due', name || ' (' || lead_no || ')' from due where owner_id is not null;

  -- given to someone but not touched within the time limit: tell the team leader, once
  for l in
    update crm_leads x set untouched_alerted_at = now()
    where x.archived_at is null and x.owner_id is not null and x.untouched_alerted_at is null
      and x.assigned_at < now() - make_interval(hours => _crm_rule_hours(x.company_id, 'untouched_sla', 24))
      and x.assigned_at > now() - interval '30 days'
      and (x.last_activity_at is null or x.last_activity_at < x.assigned_at)
      and current_company_module_enabled(x.company_id, 'crm') and _crm_rule(x.company_id, 'untouched_sla')
      and exists (select 1 from crm_stages s where s.id = x.stage_id and s.outcome = 'open')
    returning x.*
  loop
    perform _crm_tell_leader(l.company_id, l.owner_id, l.id, 'untouched', 'Lead not contacted in time', l.name || ' (' || l.lead_no || ') - ' || coalesce(_crm_person(l.owner_id), ''));
  end loop;

  with quiet as (
    update crm_leads x set inactive_flagged_at = now()
    where x.archived_at is null and x.inactive_flagged_at is null and x.owner_id is not null
      and coalesce(x.last_activity_at, x.assigned_at, x.created_at) < now() - make_interval(hours => _crm_rule_hours(x.company_id, 'inactive', 168))
      and current_company_module_enabled(x.company_id, 'crm') and _crm_rule(x.company_id, 'inactive')
      and exists (select 1 from crm_stages s where s.id = x.stage_id and s.outcome = 'open')
    returning x.*)
  insert into crm_notifications (company_id, employee_id, lead_id, kind, title, body)
  select company_id, owner_id, id, 'inactive', 'Lead has gone quiet', name || ' (' || lead_no || ')' from quiet;
end $$;

-- scores also change just with time (a follow-up date passes, old activity stops counting): recount every night
create or replace function public._crm_rescore_all() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _crm_rescore(l.id) from crm_leads l where l.archived_at is null and current_company_module_enabled(l.company_id, 'crm');
end $$;

-- ── What the app calls ────────────────────────────────────────────────────
create or replace function public.crm_request_lost(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead); st crm_stages; v_date date := nullif(p->>'last_interaction_date', '')::date;
begin
  if l.archived_at is not null then raise exception 'This lead is archived.'; end if;
  if l.lost_pending then raise exception 'A request for this lead is already waiting for approval.'; end if;
  select * into st from crm_stages where id = l.stage_id;
  if st.outcome <> 'open' then raise exception 'This lead is already closed.'; end if;
  if nullif(trim(coalesce(p->>'reason', '')), '') is null then raise exception 'Choose the reason.'; end if;
  if length(trim(coalesce(p->>'employee_remarks', ''))) < 10 then raise exception 'Write your remarks (at least 10 letters).'; end if;
  if nullif(trim(coalesce(p->>'customer_feedback', '')), '') is null then raise exception 'Write what the customer said.'; end if;
  if v_date is null or v_date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'Enter the date of the last talk with the customer.'; end if;
  if nullif(trim(coalesce(p->>'final_follow_up', '')), '') is null then raise exception 'Write the final follow-up details.'; end if;
  insert into crm_lost_requests (company_id, lead_id, requested_by, reason, employee_remarks, customer_feedback, competitor,
    last_interaction_date, final_follow_up, previous_stage)
  values (l.company_id, l.id, crm_employee_id(), trim(p->>'reason'), trim(p->>'employee_remarks'), trim(p->>'customer_feedback'),
    nullif(trim(p->>'competitor'), ''), v_date, trim(p->>'final_follow_up'), st.name);
  update crm_leads set lost_pending = true, updated_at = now() where id = l.id;
  perform _crm_history(l, 'lost_requested', st.name, 'Pending TL Approval', trim(p->>'reason'));
  if _crm_rule(l.company_id, 'lost_request') then
    perform _crm_tell_leader(l.company_id, crm_employee_id(), l.id, 'lost_request', 'Closed Lost needs your approval', l.name || ' (' || l.lead_no || ')');
  end if;
end $$;

create or replace function public.crm_decide_lost(p_request uuid, p_approve boolean, p_remarks text) returns void
language plpgsql security definer set search_path = public as $$
declare q crm_lost_requests; l crm_leads; v_lost crm_stages; v_stage text;
begin
  select * into q from crm_lost_requests where id = p_request and company_id = crm_company() for update;
  if not found then raise exception 'Request not found.'; end if;
  l := _crm_my_lead(q.lead_id);
  if q.status <> 'pending' then raise exception 'This request is already decided.'; end if;
  if crm_role() <> 'admin' then
    if q.requested_by = crm_employee_id() or l.owner_id = crm_employee_id() then raise exception 'You cannot approve your own request.'; end if;
    if not coalesce(q.requested_by = any (crm_team_ids()), false) then raise exception 'Only the team leader can decide this.'; end if;
  end if;
  if length(trim(coalesce(p_remarks, ''))) < 3 then raise exception 'Write your remarks first.'; end if;
  select name into v_stage from crm_stages where id = l.stage_id;
  if p_approve then
    select * into v_lost from crm_stages where company_id = l.company_id and outcome = 'lost' and active order by sort limit 1;
    if v_lost.id is null then raise exception 'There is no Closed Lost stage.'; end if;
    update crm_leads set stage_id = v_lost.id, stage_changed_at = now(), lost_pending = false, next_follow_up_at = null, updated_at = now() where id = l.id;
    v_stage := v_lost.name;
  else
    update crm_leads set lost_pending = false, updated_at = now() where id = l.id;
  end if;
  update crm_lost_requests set status = case when p_approve then 'approved' else 'rejected' end, tl_remarks = trim(p_remarks),
    decided_by = crm_employee_id(), decided_at = now(), final_stage = v_stage where id = q.id;
  perform _crm_history(l, case when p_approve then 'lost_approved' else 'lost_rejected' end, 'Pending TL Approval', v_stage, trim(p_remarks));
  if q.requested_by is distinct from crm_employee_id() then
    perform _crm_notify(l.company_id, q.requested_by, l.id, 'lost_decision',
      case when p_approve then 'Closed Lost approved' else 'Closed Lost rejected' end, l.name || ' (' || l.lead_no || ')');
  end if;
end $$;

create or replace function public.crm_set_stage(p_lead uuid, p_stage uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead); s crm_stages; v_from text;
begin
  if l.archived_at is not null then raise exception 'This lead is archived.'; end if;
  select * into s from crm_stages where id = p_stage and company_id = l.company_id and active;
  if not found then raise exception 'Stage not found.'; end if;
  if s.id = l.stage_id then return; end if;
  if l.lost_pending then raise exception 'A Closed Lost request is waiting for approval. Decide it first.'; end if;
  if s.outcome = 'lost' and crm_role() <> 'admin' then raise exception 'Use "Request Closed Lost". It needs the team leader''s approval.'; end if;
  if crm_role() <> 'admin' and exists (select 1 from crm_stages where id = l.stage_id and outcome = 'lost') then
    raise exception 'Only a CRM admin can reopen a lost lead.';
  end if;
  if s.outcome in ('lost', 'dropped') and nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'Write the reason first.'; end if;
  if s.code in ('site_visit_done', 'revisit_done') and crm_role() <> 'admin'
     and coalesce((select require_visit_for_completed from crm_settings where company_id = l.company_id), true)
     and not exists (select 1 from crm_tasks where lead_id = l.id and status = 'completed'
                     and type = case s.code when 'site_visit_done' then 'site_visit' else 'revisit' end) then
    raise exception 'Schedule the visit and mark it completed first. The lead then moves here by itself.';
  end if;
  select name into v_from from crm_stages where id = l.stage_id;
  update crm_leads set stage_id = s.id, stage_changed_at = now(), updated_at = now() where id = l.id;
  perform _crm_history(l, 'stage', v_from, s.name, p_note);
end $$;

-- a new lead added by hand goes to the next person in the auto-assign list, if the company set one
create or replace function public.crm_add_lead(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := crm_save_lead(null, p);
begin
  perform _crm_auto_assign(v_id);
  return v_id;
end $$;

-- your own note can be corrected for a day; the old words stay in the history
create or replace function public.crm_edit_note(p_note uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare n crm_notes; l crm_leads;
begin
  select * into n from crm_notes where id = p_note and company_id = crm_company() for update;
  if not found or n.author_id is distinct from crm_employee_id() then raise exception 'You can edit only your own note.'; end if;
  if n.created_at < now() - interval '24 hours' then raise exception 'A note can be edited only within 24 hours.'; end if;
  l := _crm_my_lead(n.lead_id);
  if nullif(trim(coalesce(p_body, '')), '') is null then raise exception 'Write the note first.'; end if;
  if trim(p_body) = n.body then return; end if;
  perform _crm_history(l, 'note_edited', null, null, 'Before: ' || n.body);
  update crm_notes set body = trim(p_body) where id = n.id;
end $$;

create or replace function public.crm_add_document(p_lead uuid, p_name text, p_path text, p_size bigint) returns void
language plpgsql security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead);
begin
  if p_path not like l.company_id::text || '/' || l.id::text || '/%' then raise exception 'Wrong file location.'; end if;
  insert into crm_documents (company_id, lead_id, name, path, size_bytes, uploaded_by)
  values (l.company_id, l.id, left(coalesce(nullif(trim(p_name), ''), 'file'), 200), p_path, coalesce(p_size, 0), crm_employee_id());
  perform _crm_history(l, 'document', null, left(p_name, 200));
end $$;

create or replace function public.crm_save_automation(p_code text, p_active boolean, p_hours int default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin();
begin
  insert into crm_automation_rules (company_id, code, active, hours) values (v_company, p_code, p_active, p_hours)
  on conflict (company_id, code) do update set active = excluded.active, hours = excluded.hours;
end $$;

create or replace function public.crm_save_scoring(p_weights jsonb, p_auto_assign uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := _crm_require_admin(); e uuid; k text; v jsonb := '{}';
begin
  perform _crm_seed(v_company);
  foreach k in array array['budget', 'engagement', 'buying', 'response', 'timeline', 'meeting', 'visit', 'followup'] loop
    if coalesce((p_weights->>k)::numeric, 0) not between 0 and 100 then raise exception 'Each weight must be between 0 and 100.'; end if;
    v := v || jsonb_build_object(k, coalesce((p_weights->>k)::numeric, 0));
  end loop;
  foreach e in array coalesce(p_auto_assign, '{}') loop
    if not _crm_assignable(v_company, e) then raise exception '% does not have CRM access.', coalesce(_crm_person(e), 'This person'); end if;
  end loop;
  update crm_settings set score_weights = v, auto_assign_ids = coalesce(p_auto_assign, '{}') where company_id = v_company;
  perform _crm_rescore(id) from crm_leads where company_id = v_company and archived_at is null;
end $$;

drop trigger if exists trg_audit_row_change on public.crm_automation_rules;
create trigger trg_audit_row_change after insert or update or delete on public.crm_automation_rules for each row execute function public.audit_row_change();

-- ── Who may call what ─────────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'crm\_%' or p.proname like '\_crm\_%'
      or p.proname in ('get_crm_access', 'list_crm_people', 'get_crm_stage_counts', 'get_crm_pipeline'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like '\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('crm-rescore', '30 20 * * *', 'select public._crm_rescore_all()');
  end if;
end $$;

-- score leads that already exist
update public.crm_leads l set last_activity_at = (select max(happened_at) from public.crm_activities a where a.lead_id = l.id) where l.last_activity_at is null;
select public._crm_rescore(id) from public.crm_leads where archived_at is null;
