-- Lead CRM: the dashboard took seconds with a few hundred leads because every number asked the database
-- about every lead separately. Same numbers, counted in one pass.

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
    and (nullif(p->>'activity_type', '') is null or l.id in (select a.lead_id from crm_activities a where a.type = p->>'activity_type'))
    and (nullif(p->>'visit_status', '') is null or case p->>'visit_status'
          when 'scheduled' then l.id in (select t.lead_id from crm_tasks t where t.type in ('site_visit', 'revisit') and t.status in ('pending', 'in_progress'))
          when 'done' then l.id in (select t.lead_id from crm_tasks t where t.type in ('site_visit', 'revisit') and t.status = 'completed')
          else l.id not in (select t.lead_id from crm_tasks t where t.type in ('site_visit', 'revisit') and t.status <> 'cancelled') end)
    and (nullif(p->>'meeting_status', '') is null or case p->>'meeting_status'
          when 'scheduled' then l.id in (select t.lead_id from crm_tasks t where t.type in ('f2f', 'vc') and t.status in ('pending', 'in_progress'))
          when 'done' then l.id in (select t.lead_id from crm_tasks t where t.type in ('f2f', 'vc') and t.status = 'completed')
          else l.id not in (select t.lead_id from crm_tasks t where t.type in ('f2f', 'vc') and t.status <> 'cancelled') end)
    -- the special lists behind the dashboard numbers: same meaning as the counts in get_crm_dashboard
    and coalesce(p->>'segment', '') in ('', 'new_today', 'assigned', 'contacted', 'qualified', 'meetings', 'vc', 'site_visits', 'revisits',
          'negotiation', 'won', 'lost', 'overdue', 'pending_tasks')
    and (coalesce(p->>'segment', '') <> 'new_today' or (l.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)
    and (coalesce(p->>'segment', '') <> 'assigned' or l.owner_id is not null)
    and (coalesce(p->>'segment', '') <> 'contacted' or l.id in (select a.lead_id from crm_activities a where a.type not in ('internal', 'other')))
    and (coalesce(p->>'segment', '') <> 'qualified' or l.stage_id in (select s.id from crm_stages s join crm_stages q on q.company_id = s.company_id and q.code = 'qualified'
          where s.outcome in ('open', 'won') and s.sort >= q.sort))
    and (coalesce(p->>'segment', '') <> 'meetings' or l.id in (select t.lead_id from crm_tasks t where t.type = 'f2f' and t.status in ('pending', 'in_progress')))
    and (coalesce(p->>'segment', '') <> 'vc' or l.id in (select t.lead_id from crm_tasks t where t.type = 'vc' and t.status in ('pending', 'in_progress')))
    and (coalesce(p->>'segment', '') <> 'site_visits' or l.id in (select t.lead_id from crm_tasks t where t.type in ('site_visit', 'revisit') and t.status <> 'cancelled'))
    and (coalesce(p->>'segment', '') <> 'revisits' or l.id in (select t.lead_id from crm_tasks t where t.type = 'revisit' and t.status in ('pending', 'in_progress')))
    and (coalesce(p->>'segment', '') <> 'negotiation' or l.stage_id in (select s.id from crm_stages s where s.code = 'negotiation'))
    and (coalesce(p->>'segment', '') <> 'won' or l.stage_id in (select s.id from crm_stages s where s.outcome = 'won'))
    and (coalesce(p->>'segment', '') <> 'lost' or l.stage_id in (select s.id from crm_stages s where s.outcome = 'lost'))
    and (coalesce(p->>'segment', '') <> 'overdue' or (l.next_follow_up_at < now() and l.stage_id in (select s.id from crm_stages s where s.outcome = 'open')))
    and (coalesce(p->>'segment', '') <> 'pending_tasks' or l.id in (select t.lead_id from crm_tasks t where t.status in ('pending', 'in_progress')));
$$;

create or replace function public.get_crm_dashboard(p jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = public as $$
  with base as materialized (
    select x.id, x.owner_id, x.source, x.created_at, x.next_follow_up_at, x.stage_id, s.outcome, s.code, s.sort as stage_sort
    from crm_filter_leads(p) x join crm_stages s on s.id = x.stage_id),
  t as materialized (select t.lead_id, t.type, t.status, t.completed_at, t.due_at from crm_tasks t where t.lead_id in (select id from base)),
  per_lead as (
    select lead_id,
      bool_or(type = 'f2f' and status in ('pending', 'in_progress')) as meetings,
      bool_or(type = 'vc' and status in ('pending', 'in_progress')) as vc,
      bool_or(type in ('site_visit', 'revisit') and status <> 'cancelled') as site_visits,
      bool_or(type = 'revisit' and status in ('pending', 'in_progress')) as revisits,
      bool_or(type in ('site_visit', 'revisit') and status = 'completed') as visited
    from t group by lead_id),
  talked as (select distinct a.lead_id from crm_activities a where a.type not in ('internal', 'other') and a.lead_id in (select id from base)),
  l as materialized (
    select b.*, c.lead_id is not null as contacted,
      coalesce(b.outcome in ('open', 'won') and b.stage_sort >= (select sort from crm_stages where code = 'qualified' limit 1), false) as qualified,
      coalesce(x.meetings, false) as meetings, coalesce(x.vc, false) as vc, coalesce(x.site_visits, false) as site_visits,
      coalesce(x.revisits, false) as revisits, coalesce(x.visited, false) as visited
    from base b left join per_lead x on x.lead_id = b.id left join talked c on c.lead_id = b.id),
  k as (select
    count(*) as total,
    count(*) filter (where (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) as new_today,
    count(*) filter (where owner_id is not null) as assigned,
    count(*) filter (where contacted) as contacted,
    count(*) filter (where qualified) as qualified,
    count(*) filter (where meetings) as meetings,
    count(*) filter (where vc) as vc,
    count(*) filter (where site_visits) as site_visits,
    count(*) filter (where revisits) as revisits,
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
          count(*) filter (where l.visited) as visits
        from l group by l.owner_id) x), '[]'),
    'visits', jsonb_build_object(
        'visited', (select count(*) from l where visited),
        'visited_booked', (select count(*) from l where visited and (outcome = 'won' or code = 'booking')),
        'booked', (select count(*) from l where outcome = 'won' or code = 'booking')),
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


drop function if exists public.crm_in_segment(public.crm_leads, text);
