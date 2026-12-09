-- ============================================================================
-- OWNER'S CONTENT LOCK
-- Content the platform owner SENDS to a company (the company's copy of a Course, Induction Day, Project or Video, with all its
-- chapters, lessons, pages, brochures and tests) can be LOCKED: the company can still HIDE it from its employees (and put it in
-- another order), but it can NOT edit or delete it. Only the platform owner (and the platform's own scheduled jobs) can.
--
-- Two controls, both owned by the platform owner:
--   1. a switch per company  (owner_lock_settings.lock_owner_content - shown in Company Controls automatically), default ON
--   2. a lock per master item (owner_content_locks) - the owner's own course / day / project / video, default LOCKED for anything
--      new. Everything sent BEFORE this feature existed is recorded as UNLOCKED so nothing changes for companies until the
--      owner decides to lock it.
-- A copy is locked only while BOTH say locked. The company's own content is never touched.
--
-- The rule is enforced in the database (triggers), not only on screen.
-- ============================================================================

-- ── the per-company switch ───────────────────────────────────────────────────
create table if not exists public.owner_lock_settings (
  company_id         uuid primary key references public.companies(id) on delete cascade,
  lock_owner_content boolean not null default true,
  updated_at         timestamptz not null default now()
);

alter table public.owner_lock_settings enable row level security;

drop policy if exists owner_lock_settings_own_select on public.owner_lock_settings;
create policy owner_lock_settings_own_select on public.owner_lock_settings
  for select to authenticated using (company_id = public.current_employee_company_id());

revoke all on public.owner_lock_settings from anon;
grant select on public.owner_lock_settings to authenticated;

insert into public.owner_lock_settings (company_id) select id from public.companies on conflict (company_id) do nothing;

create or replace function public.owner_controlled_settings_tables()
returns text[] language sql immutable as $$
  select array['quiz_settings', 'survey_settings', 'practice_settings', 'induction_settings', 'pt_settings', 'calling_app_settings', 'company_backup_settings', 'learning_settings', 'owner_lock_settings']
$$;
grant execute on function public.owner_controlled_settings_tables() to authenticated;

-- ── the per-item lock (reachable only through the functions below) ───────────
create table if not exists public.owner_content_locks (
  kind       text not null check (kind in ('course', 'induction_day', 'project', 'video')),
  source_id  uuid not null,
  locked     boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (kind, source_id)
);
alter table public.owner_content_locks enable row level security;
revoke all on public.owner_content_locks from anon, authenticated;

-- everything already sent stays as it is until the owner locks it
insert into public.owner_content_locks (kind, source_id, locked)
select distinct m.kind, m.source_id, false
from public.platform_content_map m
where m.kind in ('course', 'induction_day', 'project', 'video')
on conflict (kind, source_id) do nothing;

-- ── is this row an owner copy that is locked right now? ──────────────────────
create or replace function public._owner_parent_kind(p_kind text) returns text
language sql immutable as $$
  select case p_kind
    when 'module' then 'course'
    when 'lesson' then 'module'
    when 'resource' then 'lesson'
    when 'induction_section' then 'induction_day'
    when 'project_section' then 'project'
    when 'brochure' then 'project'
    when 'question' then 'assessment'
    when 'option' then 'question'
    else null end
$$;

create or replace function public._owner_locked(p_kind text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare k text := p_kind; i uuid := p_id; m record; n integer := 0; v_next uuid;
begin
  while n < 8 loop
    n := n + 1;
    select source_id, target_company_id, parent_target_id into m from platform_content_map where kind = k and target_id = i;
    if not found then return false; end if;                       -- not something the owner sent
    if k in ('course', 'induction_day', 'project', 'video') then   -- the top of the copy: both controls must say "locked"
      return coalesce((select s.lock_owner_content from owner_lock_settings s where s.company_id = m.target_company_id), true)
         and coalesce((select l.locked from owner_content_locks l where l.kind = k and l.source_id = m.source_id), true);
    end if;
    if m.parent_target_id is not null then
      i := m.parent_target_id;
      k := _owner_parent_kind(k);
      if k is null then return false; end if;
    else                                                          -- a test: find the lesson / card it belongs to
      select lesson_id into v_next from assessments where id = i;
      if v_next is not null then k := 'lesson'; i := v_next;
      else
        select id into v_next from induction_day_sections where assessment_id = i limit 1;
        if v_next is not null then k := 'induction_section'; i := v_next;
        else
          select id into v_next from real_estate_project_sections where assessment_id = i limit 1;
          if v_next is not null then k := 'project_section'; i := v_next; else return false; end if;
        end if;
      end if;
    end if;
  end loop;
  return false;
end $$;
revoke all on function public._owner_locked(text, uuid) from public, anon, authenticated;
revoke all on function public._owner_parent_kind(text) from public, anon, authenticated;

-- ── the guard on every table of a copy ───────────────────────────────────────
-- TG_ARGV[0] = what this table holds, TG_ARGV[1] = the column pointing at its parent (for new rows), if any.
-- A company may still change: active (hide / show) and the order of things. The owner and scheduled jobs are never stopped.
create or replace function public._owner_lock_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := TG_ARGV[0];
  v_parent_col text := case when TG_NARGS > 1 then TG_ARGV[1] else null end;
  v_parent uuid;
  v_msg constant text := 'This content belongs to the platform owner and is locked. You can hide it from your employees, but it cannot be edited or deleted.';
  v_old jsonb; v_new jsonb;
begin
  if auth.uid() is null or public.current_company_is_platform_operator() then
    return case when TG_OP = 'DELETE' then old else new end;
  end if;

  if TG_OP = 'INSERT' then
    if v_parent_col is not null then
      v_parent := nullif(to_jsonb(new) ->> v_parent_col, '')::uuid;
      if v_parent is not null and public._owner_locked(public._owner_parent_kind(v_kind), v_parent) then
        raise exception '%', v_msg using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if not public._owner_locked(v_kind, old.id) then
    return case when TG_OP = 'DELETE' then old else new end;
  end if;
  if TG_OP = 'DELETE' then raise exception '%', v_msg using errcode = '42501'; end if;

  v_old := to_jsonb(old) - 'active' - 'display_order' - 'module_order' - 'updated_at';
  v_new := to_jsonb(new) - 'active' - 'display_order' - 'module_order' - 'updated_at';
  if v_old is distinct from v_new then raise exception '%', v_msg using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public._owner_lock_guard() from public, anon, authenticated;

do $$
declare r record;
begin
  for r in select * from (values
    ('courses', 'course', null), ('modules', 'module', 'course_id'), ('lessons', 'lesson', 'module_id'),
    ('learning_resources', 'resource', 'lesson_id'), ('assessments', 'assessment', null),
    ('question_bank', 'question', 'assessment_id'), ('question_options', 'option', 'question_id'),
    ('induction_days', 'induction_day', null), ('induction_day_sections', 'induction_section', 'day_id'),
    ('real_estate_projects', 'project', null), ('real_estate_project_sections', 'project_section', 'project_id'),
    ('real_estate_project_brochures', 'brochure', 'project_id'), ('library_videos', 'video', null)
  ) as t(tbl, kind, parent_col) loop
    execute format('drop trigger if exists trg_owner_lock on public.%I', r.tbl);
    if r.parent_col is null then
      execute format('create trigger trg_owner_lock before update or delete on public.%I for each row execute function public._owner_lock_guard(%L)', r.tbl, r.kind);
    else
      execute format('create trigger trg_owner_lock before insert or update or delete on public.%I for each row execute function public._owner_lock_guard(%L, %L)', r.tbl, r.kind, r.parent_col);
    end if;
  end loop;
end $$;

-- ── what a company's screens ask: "which of my courses / days / projects are locked?" ─────────────────────────────────────
create or replace function public.my_locked_roots() returns table (kind text, id uuid)
language sql stable security definer set search_path = public as $$
  select m.kind, m.target_id
  from platform_content_map m
  where m.target_company_id = public.current_employee_company_id()
    and m.kind in ('course', 'induction_day', 'project', 'video')
    and public._owner_locked(m.kind, m.target_id)
$$;
grant execute on function public.my_locked_roots() to authenticated;

-- ── the owner's controls ─────────────────────────────────────────────────────
create or replace function public.platform_get_owner_locks() returns table (kind text, source_id uuid, locked boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can see these.' using errcode = '42501';
  end if;
  return query select l.kind, l.source_id, l.locked from owner_content_locks l;
end $$;
grant execute on function public.platform_get_owner_locks() to authenticated;

create or replace function public.platform_set_owner_lock(p_kind text, p_source uuid, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can lock content.' using errcode = '42501';
  end if;
  if p_kind not in ('course', 'induction_day', 'project', 'video') then raise exception 'Unknown content kind %', p_kind; end if;
  insert into owner_content_locks (kind, source_id, locked, updated_at) values (p_kind, p_source, coalesce(p_locked, true), now())
  on conflict (kind, source_id) do update set locked = excluded.locked, updated_at = now();
end $$;
grant execute on function public.platform_set_owner_lock(text, uuid, boolean) to authenticated;

-- lock (or unlock) everything the owner has: every item already sent plus the owner's own courses / days / projects / videos
create or replace function public.platform_set_all_owner_locks(p_locked boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.current_employee_company_id(); n integer;
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can lock content.' using errcode = '42501';
  end if;
  with ids as (
    select 'course'::text kind, id from courses where company_id = v_company
    union select 'induction_day', id from induction_days where company_id = v_company
    union select 'project', id from real_estate_projects where company_id = v_company
    union select 'video', id from library_videos where company_id = v_company
    union select m.kind, m.source_id from platform_content_map m where m.kind in ('course', 'induction_day', 'project', 'video')
  )
  insert into owner_content_locks (kind, source_id, locked, updated_at)
  select kind, id, coalesce(p_locked, true), now() from ids
  on conflict (kind, source_id) do update set locked = excluded.locked, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.platform_set_all_owner_locks(boolean) to authenticated;

notify pgrst, 'reload schema';
