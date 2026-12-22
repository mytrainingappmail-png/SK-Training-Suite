-- Lead CRM: show why a lead has its score, and let the pipeline board be searched and filtered.

-- how far each of the eight things is met, 0 to 1. The score and the bars on screen both come from here.
create or replace function public._crm_score_fractions(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  l crm_leads; st crm_stages; v_first timestamptz; v_n int; v_timeline numeric; v_meeting numeric; v_visit numeric;
begin
  select * into l from crm_leads where id = p_lead;
  if not found then return '{}'::jsonb; end if;
  select * into st from crm_stages where id = l.stage_id;
  -- engagement: five activities in 30 days is full marks
  select count(*) into v_n from crm_activities where lead_id = l.id and happened_at > now() - interval '30 days';
  -- response time: first activity after the lead was given out
  select min(happened_at) into v_first from crm_activities where lead_id = l.id;
  -- purchase timeline: the first choice in the company's list is the most urgent
  select 1 - (o.n - 1)::numeric / o.total into v_timeline
  from (select label, row_number() over (order by sort, label) as n, count(*) over () as total from crm_options
        where company_id = l.company_id and kind = 'timeline' and active) o
  where o.label = l.timeline;
  -- meetings and visits: done is full marks, scheduled is half
  select case when bool_or(status = 'completed') then 1 when bool_or(status in ('pending', 'in_progress')) then 0.5 else 0 end
  into v_meeting from crm_tasks where lead_id = l.id and type in ('f2f', 'vc');
  select case when bool_or(status = 'completed') then 1 when bool_or(status in ('pending', 'in_progress')) then 0.5 else 0 end
  into v_visit from crm_tasks where lead_id = l.id and type in ('site_visit', 'revisit');

  return jsonb_build_object(
    'budget', case when l.budget_min is not null or l.budget_max is not null then 1 else 0 end,
    'engagement', least(v_n / 5.0, 1),
    'buying', case when st.code in ('negotiation', 'booking', 'won', 'site_visit_done', 'revisit', 'revisit_done') then 1
                   when st.code in ('qualified', 'f2f', 'vc', 'site_visit') then 0.5 else 0 end,
    'response', case when v_first is null then 0
                     when v_first - coalesce(l.assigned_at, l.created_at) <= interval '1 hour' then 1
                     when v_first - coalesce(l.assigned_at, l.created_at) <= interval '1 day' then 0.6 else 0.2 end,
    'timeline', coalesce(v_timeline, 0),
    'meeting', coalesce(v_meeting, 0),
    'visit', coalesce(v_visit, 0),
    'followup', case when l.next_follow_up_at is null then 0 when l.next_follow_up_at >= now() then 1 else 0.2 end);
end $$;

-- same answer as before, now built from the fractions above
create or replace function public._crm_score(p_lead uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  l crm_leads; w jsonb; v_outcome text; v_total numeric; v_sum numeric;
begin
  select * into l from crm_leads where id = p_lead;
  if not found then return 0; end if;
  select score_weights into w from crm_settings where company_id = l.company_id;
  if w is null then return l.score; end if;
  select outcome into v_outcome from crm_stages where id = l.stage_id;
  select coalesce(sum(greatest(value::numeric, 0)), 0) into v_total from jsonb_each_text(w);
  if v_total = 0 or v_outcome in ('lost', 'dropped') then return 0; end if;
  select coalesce(sum(coalesce((w->>f.key)::numeric, 0) * f.value::numeric), 0) into v_sum
  from jsonb_each_text(_crm_score_fractions(p_lead)) f;
  return round(v_sum * 100 / v_total);
end $$;

-- for the lead panel; only for someone who may see that lead
create or replace function public.crm_score_parts(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l crm_leads := _crm_my_lead(p_lead);
begin
  return jsonb_build_object(
    'weights', coalesce((select score_weights from crm_settings where company_id = l.company_id), '{}'::jsonb),
    'fractions', _crm_score_fractions(l.id));
end $$;

-- numbers above each column, for the same search and filters as the cards under them
drop function if exists public.get_crm_pipeline(uuid[]);
create or replace function public.get_crm_pipeline(
  p_owners uuid[] default null, p_search text default '', p_source text default '', p_follow_up text default '',
  p_from timestamptz default null, p_to timestamptz default null)
returns table (stage_id uuid, leads bigint, value numeric, overdue bigint)
language sql stable security invoker set search_path = public as $$
  with q as (
    select btrim(regexp_replace(coalesce(p_search, ''), '[,()%*\\"]', ' ', 'g')) as text
  ), s as (
    select text, regexp_replace(text, '\D', '', 'g') as digits from q
  )
  select l.stage_id, count(*), coalesce(sum(coalesce(l.budget_max, l.budget_min)), 0), count(*) filter (where l.next_follow_up_at < now())
  from crm_leads l, s
  where l.archived_at is null
    and (p_owners is null or l.owner_id = any (p_owners))
    and (coalesce(p_source, '') = '' or l.source = p_source)
    and (coalesce(p_follow_up, '') = ''
      or (p_follow_up = 'overdue' and l.next_follow_up_at < now())
      or (p_follow_up = 'today' and l.next_follow_up_at >= p_from and l.next_follow_up_at < p_to)
      or (p_follow_up = 'none' and l.next_follow_up_at is null))
    and (s.text = ''
      or l.name ilike '%' || s.text || '%' or l.lead_no ilike '%' || s.text || '%'
      or l.city ilike '%' || s.text || '%' or l.project ilike '%' || s.text || '%'
      or (length(s.digits) >= 3 and l.mobile_key like '%' || right(s.digits, 10) || '%'))
  group by l.stage_id;
$$;

revoke all on function public._crm_score_fractions(uuid), public._crm_score(uuid) from public, anon, authenticated;
revoke all on function public.crm_score_parts(uuid), public.get_crm_pipeline(uuid[], text, text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.crm_score_parts(uuid), public.get_crm_pipeline(uuid[], text, text, text, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
