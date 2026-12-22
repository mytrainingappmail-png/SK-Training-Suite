-- Undoes 20261228100000_crm_dashboard_speed.sql: puts back the slower functions of phase 4. No data is involved.

create or replace function public.crm_in_segment(l public.crm_leads, p_segment text) returns boolean
language sql stable security invoker set search_path = public as $$
  select case coalesce(p_segment, '')
    when '' then true
    when 'new_today' then (l.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
    when 'assigned' then l.owner_id is not null
    when 'contacted' then exists (select 1 from crm_activities a where a.lead_id = l.id and a.type not in ('internal', 'other'))
    when 'qualified' then exists (select 1 from crm_stages s join crm_stages q on q.company_id = s.company_id and q.code = 'qualified'
                                  where s.id = l.stage_id and s.outcome in ('open', 'won') and s.sort >= q.sort)
    when 'meetings' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type = 'f2f' and t.status in ('pending', 'in_progress'))
    when 'vc' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type = 'vc' and t.status in ('pending', 'in_progress'))
    when 'site_visits' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status <> 'cancelled')
    when 'revisits' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type = 'revisit' and t.status in ('pending', 'in_progress'))
    when 'negotiation' then exists (select 1 from crm_stages s where s.id = l.stage_id and s.code = 'negotiation')
    when 'won' then exists (select 1 from crm_stages s where s.id = l.stage_id and s.outcome = 'won')
    when 'lost' then exists (select 1 from crm_stages s where s.id = l.stage_id and s.outcome = 'lost')
    when 'overdue' then l.next_follow_up_at < now() and exists (select 1 from crm_stages s where s.id = l.stage_id and s.outcome = 'open')
    when 'pending_tasks' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.status in ('pending', 'in_progress'))
    else false
  end;
$$;

create or replace function public.crm_filter_leads(p jsonb default '{}') returns setof public.crm_leads
language sql stable security invoker set search_path = public as $$
  select l.* from crm_leads l
  where l.archived_at is null
    and (nullif(p->>'created_from', '') is null or (l.created_at at time zone 'Asia/Kolkata')::date >= (p->>'created_from')::date)
    and (nullif(p->>'created_to', '') is null or (l.created_at at time zone 'Asia/Kolkata')::date <= (p->>'created_to')::date)
    and (p->'owners' is null or jsonb_typeof(p->'owners') <> 'array' or l.owner_id in (select x::uuid from jsonb_array_elements_text(p->'owners') x))
    and (nullif(p->>'stage_id', '') is null or l.stage_id = (p->>'stage_id')::uuid)
    and (nullif(p->>'outcome', '') is null or exists (select 1 from crm_stages s where s.id = l.stage_id and s.outcome = p->>'outcome'))
    and (nullif(p->>'source', '') is null or l.source = p->>'source')
    and (nullif(p->>'project', '') is null or strpos(lower(coalesce(l.project, '')), lower(p->>'project')) > 0)
    and (nullif(p->>'campaign', '') is null or strpos(lower(coalesce(l.campaign, '')), lower(p->>'campaign')) > 0)
    and (nullif(p->>'location', '') is null or strpos(lower(concat_ws(' ', l.city, l.location, l.preferred_location)), lower(p->>'location')) > 0)
    and (nullif(p->>'budget_min', '') is null or coalesce(l.budget_max, l.budget_min) >= (p->>'budget_min')::numeric)
    and (nullif(p->>'budget_max', '') is null or coalesce(l.budget_min, l.budget_max) <= (p->>'budget_max')::numeric)
    and (nullif(p->>'follow_from', '') is null or (l.next_follow_up_at at time zone 'Asia/Kolkata')::date >= (p->>'follow_from')::date)
    and (nullif(p->>'follow_to', '') is null or (l.next_follow_up_at at time zone 'Asia/Kolkata')::date <= (p->>'follow_to')::date)
    and (nullif(p->>'age_min', '') is null or l.created_at <= now() - make_interval(days => (p->>'age_min')::int))
    and (nullif(p->>'age_max', '') is null or l.created_at > now() - make_interval(days => (p->>'age_max')::int + 1))
    and (nullif(p->>'score_min', '') is null or l.score >= (p->>'score_min')::int)
    and (nullif(p->>'score_max', '') is null or l.score <= (p->>'score_max')::int)
    and (nullif(p->>'activity_type', '') is null or exists (select 1 from crm_activities a where a.lead_id = l.id and a.type = p->>'activity_type'))
    and (nullif(p->>'visit_status', '') is null or case p->>'visit_status'
          when 'scheduled' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status in ('pending', 'in_progress'))
          when 'done' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status = 'completed')
          else not exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status <> 'cancelled') end)
    and (nullif(p->>'meeting_status', '') is null or case p->>'meeting_status'
          when 'scheduled' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('f2f', 'vc') and t.status in ('pending', 'in_progress'))
          when 'done' then exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('f2f', 'vc') and t.status = 'completed')
          else not exists (select 1 from crm_tasks t where t.lead_id = l.id and t.type in ('f2f', 'vc') and t.status <> 'cancelled') end)
    and crm_in_segment(l, p->>'segment');
$$;

create or replace function public.get_crm_dashboard(p jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = public as $$
  with f as materialized (select x::crm_leads as r from crm_filter_leads(p) x),
  l as materialized (
    select (f.r).*, f.r, s.outcome, s.code from f join crm_stages s on s.id = (f.r).stage_id),
  t as materialized (select t.* from crm_tasks t where t.lead_id in (select id from l)),
  k as (select
    count(*) as total,
    count(*) filter (where crm_in_segment(r, 'new_today')) as new_today,
    count(*) filter (where owner_id is not null) as assigned,
    count(*) filter (where crm_in_segment(r, 'contacted')) as contacted,
    count(*) filter (where crm_in_segment(r, 'qualified')) as qualified,
    count(*) filter (where crm_in_segment(r, 'meetings')) as meetings,
    count(*) filter (where crm_in_segment(r, 'vc')) as vc,
    count(*) filter (where crm_in_segment(r, 'site_visits')) as site_visits,
    count(*) filter (where crm_in_segment(r, 'revisits')) as revisits,
    count(*) filter (where code = 'negotiation') as negotiation,
    count(*) filter (where outcome = 'won') as won,
    count(*) filter (where outcome = 'lost') as lost,
    count(*) filter (where next_follow_up_at < now() and outcome = 'open') as overdue
  from l)
  select jsonb_build_object(
    'kpis', (select to_jsonb(k) || jsonb_build_object('pending_tasks', (select count(*) from t where status in ('pending', 'in_progress'))) from k),
    'by_stage', coalesce((select jsonb_agg(to_jsonb(x)) from (select stage_id, count(*) as leads from l group by stage_id) x), '[]'),
    'by_source', coalesce((select jsonb_agg(to_jsonb(x) order by x.leads desc) from (
        select coalesce(nullif(source, ''), 'Not set') as source, count(*) as leads, count(*) filter (where outcome = 'won') as won from l group by 1) x), '[]'),
    'by_month', coalesce((select jsonb_agg(to_jsonb(x) order by x.month) from (
        select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM') as month, count(*) as leads, count(*) filter (where outcome = 'won') as won
        from l where created_at > date_trunc('month', now()) - interval '11 months' group by 1) x), '[]'),
    'by_owner', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select l.owner_id, count(*) as leads, count(*) filter (where l.outcome = 'won') as won, count(*) filter (where l.outcome = 'lost') as lost,
          count(*) filter (where l.next_follow_up_at < now() and l.outcome = 'open') as overdue,
          count(*) filter (where exists (select 1 from t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status = 'completed')) as visits
        from l group by l.owner_id) x), '[]'),
    'visits', jsonb_build_object(
        'visited', (select count(*) from l where exists (select 1 from t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status = 'completed')),
        'visited_booked', (select count(*) from l where (l.outcome = 'won' or l.code = 'booking')
            and exists (select 1 from t where t.lead_id = l.id and t.type in ('site_visit', 'revisit') and t.status = 'completed')),
        'booked', (select count(*) from l where l.outcome = 'won' or l.code = 'booking')),
    'lost_reasons', coalesce((select jsonb_agg(to_jsonb(x) order by x.leads desc) from (
        select coalesce((select q.reason from crm_lost_requests q where q.lead_id = l.id and q.status = 'approved' order by q.decided_at desc limit 1),
                        'Closed by admin') as reason, count(*) as leads
        from l where l.outcome = 'lost' group by 1) x), '[]'),
    'follow_up', jsonb_build_object(
        'overdue', (select count(*) from l where outcome = 'open' and next_follow_up_at < now()),
        'planned', (select count(*) from l where outcome = 'open' and next_follow_up_at >= now()),
        'none', (select count(*) from l where outcome = 'open' and next_follow_up_at is null),
        'tasks_on_time', (select count(*) from t where status = 'completed' and completed_at <= due_at + interval '1 day'),
        'tasks_late', (select count(*) from t where status = 'completed' and completed_at > due_at + interval '1 day'),
        'tasks_overdue', (select count(*) from t where status in ('pending', 'in_progress') and due_at < now())));
$$;

revoke all on function public.crm_in_segment(public.crm_leads, text) from public, anon;
grant execute on function public.crm_in_segment(public.crm_leads, text) to authenticated;
