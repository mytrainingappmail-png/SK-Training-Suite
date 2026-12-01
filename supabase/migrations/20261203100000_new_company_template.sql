-- "Template for new companies": the platform owner sets the STANDARD feature settings a company starts with. Every new company gets its
-- settings rows at creation, filled with the standard; a company that has never saved a setting also starts on the standard. Existing companies
-- are not changed (the owner uses "All companies" in Company Controls for that).
--
-- The template stores only the values the owner chose (platform_setting_defaults); everything else stays on the column defaults.

create table if not exists public.platform_setting_defaults (
  table_name text not null,
  column_name text not null,
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (table_name, column_name)
);
alter table public.platform_setting_defaults enable row level security;   -- no policy: only the owner's functions below can read / write it

-- the column defaults of the feature columns of one settings table, as json
create or replace function public.settings_default_values(p_table text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; d jsonb; r jsonb := '{}'::jsonb;
begin
  for c in select column_name, column_default from information_schema.columns where table_schema = 'public' and table_name = p_table loop
    if public.settings_column_kind(c.column_name) = 'feature' then
      if c.column_default is null then
        r := r || jsonb_build_object(c.column_name, null);
      else
        execute 'select to_jsonb((' || c.column_default || '))' into d;
        r := r || jsonb_build_object(c.column_name, d);
      end if;
    end if;
  end loop;
  return r;
end $$;

-- what the owner chose for new companies, for one table (only feature columns that still exist)
create or replace function public.settings_template_values(p_table text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(d.column_name, d.value), '{}'::jsonb)
  from public.platform_setting_defaults d
  where d.table_name = p_table
    and public.settings_column_kind(d.column_name) = 'feature'
    and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = d.table_name and c.column_name = d.column_name)
$$;

-- put the template's values on one company's row
create or replace function public.apply_settings_template(p_table text, p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare k text; tpl jsonb := public.settings_template_values(p_table);
begin
  for k in select key from jsonb_each(tpl) loop
    execute format('update public.%I t set %I = (jsonb_populate_record(null::public.%I, jsonb_build_object(%L, $1::jsonb))).%I where t.company_id = $2',
                   p_table, k, p_table, k, k) using tpl -> k, p_company;
  end loop;
end $$;

-- every settings row a company needs, created on the standard (safe to call again)
create or replace function public.ensure_company_settings_rows(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t text; n integer;
begin
  foreach t in array public.owner_controlled_settings_tables() loop
    execute format('insert into public.%I (company_id) values ($1) on conflict (company_id) do nothing', t) using p_company;
    get diagnostics n = row_count;
    if n = 1 then perform public.apply_settings_template(t, p_company); end if;
  end loop;
end $$;

create or replace function public.trg_company_settings_rows()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.ensure_company_settings_rows(new.id);
  return new;
end $$;
drop trigger if exists trg_company_settings_rows on public.companies;
create trigger trg_company_settings_rows after insert on public.companies for each row execute function public.trg_company_settings_rows();

-- a company's own first save starts its feature columns on the standard (defaults + the owner's template)
create or replace function public.guard_feature_settings()
returns trigger language plpgsql set search_path = public as $$
declare
  k text;
  had_row boolean;
begin
  if current_user not in ('authenticated', 'anon') or public.current_company_is_platform_operator() then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if public.settings_column_kind(k) = 'feature' and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception 'This setting is controlled by the platform owner and cannot be changed by the company.' using errcode = '42501';
      end if;
    end loop;
    return new;
  end if;

  execute format('select exists (select 1 from public.%I x where x.company_id = $1)', tg_table_name) into had_row using (to_jsonb(new) ->> 'company_id')::uuid;
  if had_row then return new; end if;

  return jsonb_populate_record(new, public.settings_default_values(tg_table_name) || public.settings_template_values(tg_table_name));
end $$;

-- Company Controls: p_company = null means "the template for new companies"
create or replace function public.platform_company_settings(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t text; n integer;
  result jsonb := '[]'::jsonb;
  cols jsonb; checks jsonb; vals jsonb;
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can open Company Controls.' using errcode = '42501';
  end if;
  foreach t in array public.owner_controlled_settings_tables() loop
    select coalesce(jsonb_agg(jsonb_build_object('name', c.column_name, 'type', c.udt_name, 'nullable', c.is_nullable = 'YES') order by c.ordinal_position), '[]'::jsonb)
      into cols
      from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = t
        and public.settings_column_kind(c.column_name) = 'feature'
        and c.udt_name in ('bool', 'int4', 'int8', 'numeric', 'text', 'varchar', 'time');
    select coalesce(jsonb_agg(pg_get_constraintdef(k.oid)), '[]'::jsonb) into checks
      from pg_constraint k where k.conrelid = ('public.' || t)::regclass and k.contype = 'c';
    if p_company is null then
      vals := public.settings_default_values(t) || public.settings_template_values(t);
    else
      execute format('insert into public.%I (company_id) values ($1) on conflict (company_id) do nothing', t) using p_company;
      get diagnostics n = row_count;
      if n = 1 then perform public.apply_settings_template(t, p_company); end if;
      execute format('select to_jsonb(s) from public.%I s where s.company_id = $1', t) into vals using p_company;
    end if;
    result := result || jsonb_build_array(jsonb_build_object('table', t, 'columns', cols, 'checks', checks, 'values', vals));
  end loop;
  return result;
end $$;

create or replace function public.platform_set_company_setting(p_company uuid, p_table text, p_column text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can change company settings.' using errcode = '42501';
  end if;
  if not (p_table = any (public.owner_controlled_settings_tables())) then
    raise exception 'Unknown settings table.' using errcode = '22023';
  end if;
  if public.settings_column_kind(p_column) <> 'feature'
     or not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = p_table and c.column_name = p_column) then
    raise exception 'That is not a feature setting.' using errcode = '22023';
  end if;

  if p_company is null then
    -- the template: prove the value is acceptable (type and the table's own rules) on a scratch copy of the table, then keep it
    execute format('create temp table _tpl_check (like public.%I including defaults including constraints) on commit drop', p_table);
    begin
      execute 'insert into _tpl_check (company_id) values (gen_random_uuid())';
      execute format('update _tpl_check t set %I = (jsonb_populate_record(null::public.%I, jsonb_build_object(%L, $1::jsonb))).%I', p_column, p_table, p_column, p_column) using p_value;
    exception when others then
      execute 'drop table if exists _tpl_check';
      raise;
    end;
    execute 'drop table if exists _tpl_check';
    insert into public.platform_setting_defaults (table_name, column_name, value) values (p_table, p_column, p_value)
      on conflict (table_name, column_name) do update set value = excluded.value, updated_at = now();
    return;
  end if;

  if not exists (select 1 from public.companies where id = p_company) then
    raise exception 'Unknown company.' using errcode = '22023';
  end if;
  execute format('insert into public.%I (company_id) values ($1) on conflict (company_id) do nothing', p_table) using p_company;
  get diagnostics n = row_count;
  if n = 1 then perform public.apply_settings_template(p_table, p_company); end if;
  execute format('update public.%I t set %I = (jsonb_populate_record(null::public.%I, jsonb_build_object(%L, $1::jsonb))).%I, updated_at = now() where t.company_id = $2',
                 p_table, p_column, p_table, p_column, p_column)
    using p_value, p_company;
end $$;

revoke all on function public.settings_default_values(text), public.settings_template_values(text), public.apply_settings_template(text, uuid), public.ensure_company_settings_rows(uuid) from public, anon, authenticated;
-- the first-save guard runs as the signed-in company and needs to read the standard (defaults + template) - it is not sensitive
grant execute on function public.settings_default_values(text), public.settings_template_values(text) to authenticated;
