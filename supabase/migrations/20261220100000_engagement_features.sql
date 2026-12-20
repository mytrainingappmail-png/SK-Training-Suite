-- Engagement features for employees and managers:
--   1. Learning streak + badges        -> my_learning_days()            (what the employee did on which day)
--   2. "Who is behind" for managers    -> team_learning_activity()      (last day each person did anything)
--   3. Star ratings for training       -> training_ratings              (lesson / induction day / project / course)
--   4. Revision cards                  -> my_revision_due() + revision_answer() + revision_progress
--   5. Owner switches in Company Controls (learning_settings): streak_enabled, tasks_enabled, rating_enabled, revision_enabled
-- Nothing here changes an existing table's data. Rollback: rollbacks/20261220100000_engagement_features_rollback.sql

-- ═══ 0. A time zone that is always valid (a bad name from a browser falls back to India time) ═══
create or replace function public.safe_tz(p text) returns text
language sql stable set search_path = public as $$
  select case when p is not null and exists (select 1 from pg_timezone_names where name = p) then p else 'Asia/Kolkata' end
$$;
grant execute on function public.safe_tz(text) to authenticated;

-- ═══ 1. Owner switches ═══
alter table public.learning_settings
  add column if not exists streak_enabled   boolean not null default true,
  add column if not exists tasks_enabled    boolean not null default true,
  add column if not exists rating_enabled   boolean not null default true,
  add column if not exists revision_enabled boolean not null default true;

-- ═══ 2. What the signed-in employee learned on which day (streak + badges are worked out from this) ═══
-- One row per day and kind of activity, last 400 days. Only the caller's own activity is ever returned.
create or replace function public.my_learning_days(p_tz text default 'Asia/Kolkata')
returns table(day date, kind text, n integer)
language sql stable security definer set search_path = public as $$
  with z as (select public.safe_tz(p_tz) as name),
  me as (select id from public.employees where auth_user_id = auth.uid() limit 1),
  ev as (
    select lp.completed_at as at, 'lesson'::text as kind
      from public.lesson_progress lp join public.enrollments en on en.id = lp.enrollment_id join me on en.employee_id = me.id
    union all select r.read_at, 'reading' from public.reading_progress r join me on r.employee_id = me.id
    union all select c.completed_at, 'induction' from public.induction_day_completions c join me on c.employee_id = me.id
    union all select v.viewed_at, 'induction' from public.induction_section_views v join me on v.employee_id = me.id
    union all select x.created_at, 'induction' from public.induction_card_responses x join me on x.employee_id = me.id
    union all select p.completed_at, 'project' from public.real_estate_project_progress p join me on p.employee_id = me.id
    union all select a.created_at, 'practice' from public.practice_attempts a join me on a.employee_id = me.id
    union all select coalesce(t.submitted_at, t.completed_at, t.started_at), 'test' from public.assessment_attempts t join me on t.employee_id = me.id
  )
  select (ev.at at time zone z.name)::date as day, ev.kind, count(*)::integer as n
  from ev cross join z
  where ev.at is not null and ev.at >= now() - interval '400 days'
  group by 1, 2
  order by 1
$$;
revoke all on function public.my_learning_days(text) from public, anon;
grant execute on function public.my_learning_days(text) to authenticated;

-- ═══ 3. For managers: when did each person last do anything? (company administrators only, own company only) ═══
create or replace function public.team_learning_activity(p_tz text default 'Asia/Kolkata', p_days integer default 30)
returns table(employee_id uuid, last_active date, active_days integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_company uuid;
  z text := public.safe_tz(p_tz);
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 400);
begin
  if not public.current_employee_is_company_admin() then
    raise exception 'Only a company administrator can see this.' using errcode = '42501';
  end if;
  v_company := public.current_employee_company_id();

  return query
  with emp as (select e.id from public.employees e where e.company_id = v_company and e.active is not false),
  ev as (
    select en.employee_id as emp_id, lp.completed_at as at
      from public.lesson_progress lp join public.enrollments en on en.id = lp.enrollment_id where lp.company_id = v_company
    union all select r.employee_id, r.read_at from public.reading_progress r join emp on emp.id = r.employee_id
    union all select c.employee_id, c.completed_at from public.induction_day_completions c where c.company_id = v_company
    union all select v.employee_id, v.viewed_at from public.induction_section_views v join emp on emp.id = v.employee_id
    union all select x.employee_id, x.created_at from public.induction_card_responses x where x.company_id = v_company
    union all select p.employee_id, p.completed_at from public.real_estate_project_progress p where p.company_id = v_company
    union all select a.employee_id, a.created_at from public.practice_attempts a where a.company_id = v_company
    union all select t.employee_id, coalesce(t.submitted_at, t.completed_at, t.started_at) from public.assessment_attempts t join emp on emp.id = t.employee_id
  )
  select emp.id,
         max((ev.at at time zone z)::date),
         (count(distinct case when ev.at >= now() - make_interval(days => v_days) then (ev.at at time zone z)::date end))::integer
  from emp
  left join ev on ev.emp_id = emp.id and ev.at is not null and ev.at >= now() - interval '400 days'
  group by emp.id;
end
$$;
revoke all on function public.team_learning_activity(text, integer) from public, anon;
grant execute on function public.team_learning_activity(text, integer) to authenticated;

-- ═══ 4. Star ratings for training content ═══
create table if not exists public.training_ratings (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null default public.current_employee_company_id() references public.companies(id) on delete cascade,
  employee_id uuid not null default public.my_employee_id() references public.employees(id) on delete cascade,
  kind        text not null check (kind in ('lesson', 'induction_day', 'project', 'course')),
  item_id     uuid not null,
  item_title  text not null default '' check (char_length(item_title) <= 200),
  stars       integer not null check (stars between 1 and 5),
  comment     text not null default '' check (char_length(comment) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (employee_id, kind, item_id)
);
create index if not exists training_ratings_company_idx on public.training_ratings (company_id, kind, item_id);

alter table public.training_ratings enable row level security;

drop policy if exists training_ratings_select on public.training_ratings;
create policy training_ratings_select on public.training_ratings for select to authenticated
  using (employee_id = public.my_employee_id()
         or (company_id = public.current_employee_company_id() and public.current_employee_is_company_admin()));

drop policy if exists training_ratings_insert on public.training_ratings;
create policy training_ratings_insert on public.training_ratings for insert to authenticated
  with check (employee_id = public.my_employee_id() and company_id = public.current_employee_company_id());

drop policy if exists training_ratings_update on public.training_ratings;
create policy training_ratings_update on public.training_ratings for update to authenticated
  using (employee_id = public.my_employee_id())
  with check (employee_id = public.my_employee_id() and company_id = public.current_employee_company_id());

revoke all on public.training_ratings from anon;
grant select, insert, update on public.training_ratings to authenticated;

-- ═══ 5. Revision cards: questions the employee got wrong in a test they later PASSED, asked again after 1, 3, 7 and 21 days ═══
-- (Tests the employee has not passed are left out on purpose: showing the right answers there would let a person look the
--  answers up and retake the test.)
create table if not exists public.revision_progress (
  employee_id uuid not null default public.my_employee_id() references public.employees(id) on delete cascade,
  question_id uuid not null references public.question_bank(id) on delete cascade,
  box         integer not null default 1 check (box between 1 and 5),   -- 5 = learned
  due_on      date not null,
  updated_at  timestamptz not null default now(),
  primary key (employee_id, question_id)
);
alter table public.revision_progress enable row level security;
drop policy if exists revision_progress_select on public.revision_progress;
create policy revision_progress_select on public.revision_progress for select to authenticated using (employee_id = public.my_employee_id());
revoke all on public.revision_progress from anon;
grant select on public.revision_progress to authenticated;

create or replace function public.my_revision_due(p_tz text default 'Asia/Kolkata', p_limit integer default 10)
returns table(question_id uuid, question_text text, assessment_title text, box integer, options jsonb)
language sql stable security definer set search_path = public as $$
  with z as (select public.safe_tz(p_tz) as name),
  me as (select id from public.employees where auth_user_id = auth.uid() limit 1),
  my_attempts as (
    select t.id, t.assessment_id, t.passed from public.assessment_attempts t join me on t.employee_id = me.id
    where t.submitted_at is not null or t.completed_at is not null
  ),
  passed as (select distinct assessment_id from my_attempts where passed is true),
  last_ans as (
    select distinct on (aa.question_id) aa.question_id, aa.is_correct, aa.answered_at, a.assessment_id
    from public.assessment_answers aa join my_attempts a on a.id = aa.attempt_id
    order by aa.question_id, aa.answered_at desc
  ),
  wrong as (
    select l.question_id, l.answered_at, l.assessment_id from last_ans l join passed p on p.assessment_id = l.assessment_id
    where l.is_correct is false
  )
  select q.id, q.question_text, s.assessment_title,
         coalesce(rp.box, 1),
         (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text, 'correct', o.is_correct) order by o.display_order)
            from public.question_options o where o.question_id = q.id)
  from wrong w
  join public.question_bank q on q.id = w.question_id and q.active is not false
  join public.assessments s on s.id = q.assessment_id
  cross join z
  left join public.revision_progress rp on rp.employee_id = (select id from me) and rp.question_id = q.id
  where coalesce(rp.box, 1) < 5
    and coalesce(rp.due_on, (w.answered_at at time zone z.name)::date + 1) <= (now() at time zone z.name)::date
    and (select count(*) from public.question_options o where o.question_id = q.id) >= 2
    and (select count(*) from public.question_options o where o.question_id = q.id and o.is_correct) = 1
  order by coalesce(rp.due_on, (w.answered_at at time zone z.name)::date + 1), q.id
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;
revoke all on function public.my_revision_due(text, integer) from public, anon;
grant execute on function public.my_revision_due(text, integer) to authenticated;

-- how many are waiting (for the badge on the home page), without sending the questions
create or replace function public.my_revision_count(p_tz text default 'Asia/Kolkata')
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.my_revision_due(p_tz, 50)
$$;
revoke all on function public.my_revision_count(text) from public, anon;
grant execute on function public.my_revision_count(text) to authenticated;

-- the employee says whether they got a card right: right -> next box (longer wait), wrong -> back to box 1 (tomorrow)
create or replace function public.revision_answer(p_question_id uuid, p_correct boolean, p_tz text default 'Asia/Kolkata')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid;
  v_today date := (now() at time zone public.safe_tz(p_tz))::date;
  v_box integer;
  v_next integer;
begin
  select id into v_me from public.employees where auth_user_id = auth.uid() limit 1;
  if v_me is null then raise exception 'Sign in to continue.' using errcode = '42501'; end if;
  -- only a question this person really answered
  if not exists (
    select 1 from public.assessment_answers aa join public.assessment_attempts t on t.id = aa.attempt_id
    where aa.question_id = p_question_id and t.employee_id = v_me
  ) then raise exception 'This question is not in your revision list.' using errcode = '42501'; end if;

  select box into v_box from public.revision_progress where employee_id = v_me and question_id = p_question_id;
  v_box := coalesce(v_box, 1);
  v_next := case when p_correct then least(v_box + 1, 5) else 1 end;
  insert into public.revision_progress (employee_id, question_id, box, due_on, updated_at)
  values (v_me, p_question_id, v_next, v_today + case v_next when 1 then 1 when 2 then 3 when 3 then 7 when 4 then 21 else 3650 end, now())
  on conflict (employee_id, question_id) do update
    set box = excluded.box, due_on = excluded.due_on, updated_at = now();
end
$$;
revoke all on function public.revision_answer(uuid, boolean, text) from public, anon;
grant execute on function public.revision_answer(uuid, boolean, text) to authenticated;
