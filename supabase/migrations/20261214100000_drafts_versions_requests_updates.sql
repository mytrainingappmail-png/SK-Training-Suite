-- ============================================================================
-- Four small safety / communication helpers
--   1. content_drafts       - an unsaved editor is copied to the server every minute or so, so a closed tab / power cut loses nothing.
--                             One draft per person per item. Never shown to employees.
--   2. content_versions     - every time a lesson / card is SAVED, a copy of what was saved is kept (the newest 10 per item), so an
--                             older version can be brought back.
--   3. owner_change_requests - a company that cannot edit a locked item can send the platform owner a short note.
--   4. owner_updated_at     - the moment the owner's update changed a company's copy, so the company can see "Updated by the owner".
-- ============================================================================

-- ── 1. drafts ────────────────────────────────────────────────────────────────
create table if not exists public.content_drafts (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id    uuid not null default auth.uid(),
  item_kind  text not null check (item_kind in ('lesson', 'induction_section', 'project_section')),
  item_key   text not null,                       -- the item's id, or 'new:<parent id>' for something not saved yet
  snapshot   jsonb not null,
  updated_at timestamptz not null default now(),
  unique (user_id, item_kind, item_key)
);
alter table public.content_drafts enable row level security;
drop policy if exists content_drafts_own on public.content_drafts;
create policy content_drafts_own on public.content_drafts
  for all to authenticated
  using (user_id = auth.uid() and company_id = public.current_employee_company_id())
  with check (user_id = auth.uid() and company_id = public.current_employee_company_id());
revoke all on public.content_drafts from anon;
grant select, insert, update, delete on public.content_drafts to authenticated;

-- old drafts tidy themselves: whoever writes a draft also clears that person's drafts older than 30 days
create or replace function public._content_drafts_tidy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from content_drafts where user_id = new.user_id and updated_at < now() - interval '30 days';
  return null;
end $$;
drop trigger if exists trg_content_drafts_tidy on public.content_drafts;
create trigger trg_content_drafts_tidy after insert on public.content_drafts for each row execute function public._content_drafts_tidy();

-- ── 2. versions ──────────────────────────────────────────────────────────────
create table if not exists public.content_versions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  item_kind     text not null check (item_kind in ('lesson', 'induction_section', 'project_section')),
  item_key      text not null,
  snapshot      jsonb not null,
  saved_by      uuid default auth.uid(),
  saved_by_name text not null default '',
  created_at    timestamptz not null default clock_timestamp()
);
create index if not exists content_versions_item_idx on public.content_versions (item_kind, item_key, created_at desc);
alter table public.content_versions enable row level security;
drop policy if exists content_versions_company_select on public.content_versions;
create policy content_versions_company_select on public.content_versions
  for select to authenticated using (company_id = public.current_employee_company_id());
drop policy if exists content_versions_company_insert on public.content_versions;
create policy content_versions_company_insert on public.content_versions
  for insert to authenticated with check (company_id = public.current_employee_company_id());
revoke all on public.content_versions from anon;
grant select, insert on public.content_versions to authenticated;

-- keep the newest 10 per item
create or replace function public._content_versions_trim() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from content_versions v
  where v.item_kind = new.item_kind and v.item_key = new.item_key and v.company_id = new.company_id
    and v.id not in (select id from content_versions where item_kind = new.item_kind and item_key = new.item_key and company_id = new.company_id
                     order by created_at desc limit 10);
  return null;
end $$;
drop trigger if exists trg_content_versions_trim on public.content_versions;
create trigger trg_content_versions_trim after insert on public.content_versions for each row execute function public._content_versions_trim();

-- drafts and versions are working copies: a company backup does not need them
create or replace function public._backup_skip_tables() returns text[]
language sql immutable as $$
  select array[
    'company_backups', 'company_backup_settings',                      -- the backups themselves
    'audit_events', 'client_errors', 'edge_rate_limits',               -- logs
    'translation_cache', 'translation_usage', 'ai_quiz_generations',   -- caches / usage counters
    'notification_outbox', 'certificate_generation_queue',             -- queues
    'content_drafts', 'content_versions'                               -- working copies of editors
  ]::text[];
$$;

-- ── 3. "please change this for us" notes to the platform owner ──────────────
create table if not exists public.owner_change_requests (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete cascade,
  kind              text not null check (kind in ('course', 'induction_day', 'project', 'video')),
  item_id           uuid not null,                -- the company's own copy
  item_title        text not null default '',
  message           text not null,
  requested_by      uuid default auth.uid(),
  requested_by_name text not null default '',
  status            text not null default 'open' check (status in ('open', 'done')),
  created_at        timestamptz not null default now(),
  handled_at        timestamptz
);
alter table public.owner_change_requests enable row level security;
revoke all on public.owner_change_requests from anon, authenticated;   -- only through the functions below

create or replace function public.request_owner_change(p_kind text, p_item uuid, p_title text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.current_employee_company_id(); v_name text;
begin
  if v_company is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'Write what you would like changed.'; end if;
  if p_kind not in ('course', 'induction_day', 'project', 'video') then raise exception 'Unknown content kind %', p_kind; end if;
  if not exists (select 1 from platform_content_map m where m.kind = p_kind and m.target_id = p_item and m.target_company_id = v_company) then
    raise exception 'That item was not sent by the platform owner.';
  end if;
  select coalesce(nullif(trim(e.first_name || ' ' || coalesce(e.last_name, '')), ''), 'Admin') into v_name from employees e where e.auth_user_id = auth.uid() limit 1;
  insert into owner_change_requests (company_id, kind, item_id, item_title, message, requested_by_name)
  values (v_company, p_kind, p_item, left(coalesce(p_title, ''), 200), left(trim(p_message), 2000), coalesce(v_name, 'Admin'));
end $$;
grant execute on function public.request_owner_change(text, uuid, text, text) to authenticated;

create or replace function public.platform_list_change_requests(p_include_done boolean default false)
returns table (id uuid, company_id uuid, company_name text, kind text, item_title text, message text, requested_by_name text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can see these.' using errcode = '42501';
  end if;
  return query
    select r.id, r.company_id, c.company_name::text, r.kind, r.item_title, r.message, r.requested_by_name, r.status, r.created_at
    from owner_change_requests r left join companies c on c.id = r.company_id
    where p_include_done or r.status = 'open'
    order by r.created_at desc limit 200;
end $$;
grant execute on function public.platform_list_change_requests(boolean) to authenticated;

create or replace function public.platform_close_change_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can do this.' using errcode = '42501';
  end if;
  update owner_change_requests set status = 'done', handled_at = now() where id = p_id;
end $$;
grant execute on function public.platform_close_change_request(uuid) to authenticated;

-- ── 4. "updated by the owner" ────────────────────────────────────────────────
alter table public.platform_content_map add column if not exists owner_updated_at timestamptz;

-- an update counts only when it really changed the copy (the fingerprint of the master moved)
create or replace function public._pcm_mark_owner_update() returns trigger
language plpgsql as $$
begin
  if new.synced_at is distinct from old.synced_at and new.root_fingerprint is distinct from old.root_fingerprint and old.root_fingerprint is not null then
    new.owner_updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists trg_pcm_mark_owner_update on public.platform_content_map;
create trigger trg_pcm_mark_owner_update before update on public.platform_content_map for each row execute function public._pcm_mark_owner_update();

create or replace function public.my_owner_updates() returns table (kind text, id uuid, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.kind, m.target_id, m.owner_updated_at
  from platform_content_map m
  where m.target_company_id = public.current_employee_company_id()
    and m.kind in ('course', 'induction_day', 'project', 'video')
    and m.owner_updated_at > now() - interval '14 days'
$$;
grant execute on function public.my_owner_updates() to authenticated;

notify pgrst, 'reload schema';
