-- Recycle Bin for the platform owner's content (courses, lessons, induction, projects, scripts, help articles ...).
-- When the platform owner deletes one of these, the database first copies the rows - including everything that is removed
-- with them (a course takes its modules, lessons, questions and progress along) - into the bin for 30 days.
-- Deletes made by any other company are not touched by this.

create table if not exists public.content_bin_items (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null,               -- no foreign key on purpose: the bin must never block removing a company
  txid       bigint not null,
  kind       text not null,               -- table the deleted thing came from
  title      text not null default '',
  deleted_by uuid,
  deleted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);
create index if not exists idx_content_bin_items_company on public.content_bin_items (company_id, deleted_at desc);
create index if not exists idx_content_bin_items_txid on public.content_bin_items (txid);

create table if not exists public.content_bin_rows (
  seq        bigserial primary key,
  item_id    uuid not null references public.content_bin_items(id) on delete cascade,
  table_name text not null,
  payload    jsonb not null
);
create index if not exists idx_content_bin_rows_item on public.content_bin_rows (item_id, seq);

alter table public.content_bin_items enable row level security;
alter table public.content_bin_rows enable row level security;   -- no policies: only the functions below read it

drop policy if exists content_bin_items_owner_read on public.content_bin_items;
create policy content_bin_items_owner_read on public.content_bin_items
  for select using (current_company_is_platform_operator() and company_id = current_employee_company_id() and current_employee_is_company_admin());
drop policy if exists content_bin_items_owner_delete on public.content_bin_items;
create policy content_bin_items_owner_delete on public.content_bin_items
  for delete using (current_company_is_platform_operator() and company_id = current_employee_company_id() and current_employee_is_company_admin());

revoke insert, update on public.content_bin_items from anon, authenticated;
revoke all on public.content_bin_rows from anon, authenticated;

-- ── Copy a row into the bin just before it is deleted ──────────────────────────────────────────────
create or replace function public.content_bin_capture() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_item uuid;
  v_row jsonb;
begin
  if not coalesce(current_company_is_platform_operator(), false) then return old; end if;
  v_row := to_jsonb(old);
  -- removed because its parent is being removed: it belongs to the parent's entry
  if pg_trigger_depth() > 1 then
    select id into v_item from content_bin_items where txid = txid_current() order by deleted_at desc, ctid desc limit 1;
    if v_item is not null then
      insert into content_bin_rows (item_id, table_name, payload) values (v_item, tg_table_name, v_row);
    end if;
    return old;
  end if;
  -- deleted directly: a new entry, but only for things a person thinks of as "a thing"
  if tg_nargs = 0 or tg_argv[0] <> 'root' then return old; end if;
  insert into content_bin_items (company_id, txid, kind, title, deleted_by)
  values (
    current_employee_company_id(), txid_current(), tg_table_name,
    left(coalesce(v_row->>'title', v_row->>'name', v_row->>'project_name', v_row->>'assessment_title', v_row->>'subject_name', v_row->>'subject', v_row->>'city_name', v_row->>'course_name', v_row->>'module_name', v_row->>'lesson_title',
                  v_row->>'assessment_name', v_row->>'question_text', v_row->>'path_name', v_row->>'template_name',
                  v_row->>'category_name', v_row->>'resource_title', 'Untitled'), 200),
    auth.uid()
  ) returning id into v_item;
  insert into content_bin_rows (item_id, table_name, payload) values (v_item, tg_table_name, v_row);
  return old;
end;
$$;

do $$
declare
  roots text[] := array[
    'courses', 'modules', 'lessons', 'assessments', 'question_bank', 'learning_paths',
    'induction_days', 'induction_day_sections',
    'real_estate_projects', 'real_estate_project_sections', 'real_estate_project_categories', 'real_estate_project_brochures',
    'scripts', 'help_articles', 'brainstorming_items', 'email_templates', 'market_data_entries',
    'video_subjects', 'library_videos', 'employee_of_the_month', 'course_categories'];
  t text;
begin
  -- the things themselves, and every table whose rows are removed along with them
  for t in
    with recursive tree(rel) as (
      select to_regclass('public.' || r)::oid from unnest(roots) r where to_regclass('public.' || r) is not null
      union
      select c.conrelid from pg_constraint c join tree on c.confrelid = tree.rel
      where c.contype = 'f' and c.confdeltype = 'c' and c.connamespace = 'public'::regnamespace
    )
    select cl.relname from tree join pg_class cl on cl.oid = tree.rel
  loop
    execute format('drop trigger if exists trg_content_bin on public.%I', t);
    execute format('create trigger trg_content_bin before delete on public.%I for each row execute function public.content_bin_capture(%L)',
                   t, case when t = any(roots) then 'root' else 'child' end);
  end loop;
end $$;

-- ── Put it back ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.restore_content_bin(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  item content_bin_items%rowtype;
  r record;
  cols text;
  waiting bigint[];
  still bigint[];
  last_error text;
begin
  select * into item from content_bin_items where id = p_id for update;
  if not found then raise exception 'That item is no longer in the bin.'; end if;
  if not (coalesce(current_company_is_platform_operator(), false) and item.company_id = current_employee_company_id() and current_employee_is_company_admin()) then
    raise exception 'You are not allowed to restore this.';
  end if;

  select array_agg(seq order by seq) into waiting from content_bin_rows where item_id = p_id;
  -- a row may need another one first, so go round again for as long as something still goes in
  while coalesce(array_length(waiting, 1), 0) > 0 loop
    still := '{}';
    for r in select seq, table_name, payload from content_bin_rows where seq = any(waiting) order by seq loop
      select string_agg(quote_ident(attname), ', ' order by attnum) into cols
      from pg_attribute
      where attrelid = to_regclass('public.' || quote_ident(r.table_name)) and attnum > 0 and not attisdropped and attgenerated = '';
      begin
        execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1)', r.table_name, cols)
          using r.payload;
      exception
        when unique_violation then
          if r.seq = (select min(seq) from content_bin_rows where item_id = p_id) then
            raise exception 'It could not be restored: something with the same name or code exists now.';
          end if;   -- an extra row that already came back by itself is fine
        when others then
          still := still || r.seq;
          last_error := sqlerrm;
      end;
    end loop;
    if coalesce(array_length(still, 1), 0) = array_length(waiting, 1) then
      raise exception 'It could not be restored. What it belongs to was deleted too - restore that first. (%)', left(last_error, 120);
    end if;
    waiting := still;
  end loop;

  delete from content_bin_items where id = p_id;
  return item.title;
end;
$$;

-- old entries are cleared whenever the bin is opened
create or replace function public.purge_content_bin() returns void
language sql security definer set search_path = public as $$
  delete from content_bin_items where expires_at < now();
$$;

revoke all on function public.restore_content_bin(uuid) from public, anon;
revoke all on function public.purge_content_bin() from public, anon;
grant execute on function public.restore_content_bin(uuid) to authenticated;
grant execute on function public.purge_content_bin() to authenticated;

-- the bin is not part of a company backup
create or replace function public._backup_skip_tables() returns text[]
language sql immutable as $$
  select array[
    'company_backups', 'company_backup_settings',                      -- the backups themselves
    'audit_events', 'client_errors', 'edge_rate_limits',               -- logs
    'translation_cache', 'translation_usage', 'ai_quiz_generations',   -- caches / usage counters
    'notification_outbox', 'certificate_generation_queue',             -- queues
    'content_drafts', 'content_versions',                              -- working copies of editors
    'content_bin_items', 'content_bin_rows'                            -- recycle bin
  ]::text[];
$$;
