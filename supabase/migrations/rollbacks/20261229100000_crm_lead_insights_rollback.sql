-- Puts back the score and pipeline functions as they were before 20261229100000.

drop function if exists public.crm_score_parts(uuid);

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

drop function if exists public._crm_score_fractions(uuid);

drop function if exists public.get_crm_pipeline(uuid[], text, text, text, timestamptz, timestamptz);
create or replace function public.get_crm_pipeline(p_owners uuid[] default null)
returns table (stage_id uuid, leads bigint, value numeric, overdue bigint)
language sql stable security invoker set search_path = public as $$
  select stage_id, count(*), coalesce(sum(coalesce(budget_max, budget_min)), 0), count(*) filter (where next_follow_up_at < now())
  from crm_leads
  where archived_at is null and (p_owners is null or owner_id = any (p_owners))
  group by stage_id;
$$;

revoke all on function public._crm_score(uuid) from public, anon, authenticated;
revoke all on function public.get_crm_pipeline(uuid[]) from public, anon;
grant execute on function public.get_crm_pipeline(uuid[]) to authenticated;

notify pgrst, 'reload schema';
