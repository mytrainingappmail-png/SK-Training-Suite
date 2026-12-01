-- "Company Controls" - the platform owner sets every company's FEATURE settings (how Live Quiz / Exam / Survey / Practice / Induction /
-- Performance Tracker / Calling App / Backup behave). A company keeps only its own CONTENT and APPEARANCE (names, logos, wording, colours,
-- music files). The next migration step stops companies from writing the feature columns; this one gives the owner the way to do it.
--
-- Which column is which is decided in ONE place (settings_column_kind): 'system' (bookkeeping), 'content' (company's own: appearance /
-- branding / wording / media) or 'feature' (behaviour: switches, limits, rules). A column added in future is a FEATURE by default, so a new
-- setting is owner-only until deliberately called content.

create or replace function public.settings_column_kind(p_column text)
returns text language sql immutable as $$
  select case
    when p_column in ('company_id', 'updated_at', 'created_at', 'last_weekly_at') then 'system'
    when p_column like '%\_url' escape '\'
      or p_column like 'brand\_%' escape '\'
      or p_column like 'bg\_%' escape '\'
      or p_column like 'login\_%' escape '\'
      or p_column like 'result\_%\_title' escape '\'
      or p_column like 'result\_%\_message' escape '\'
      or p_column like '%music%'
      or p_column in ('footer_text', 'rank_titles', 'option_colors', 'option_font_size', 'certificate_title', 'notify_email')
      or p_column like '%\_reminder\_title' escape '\'
      or p_column like '%\_reminder\_message' escape '\'
      then 'content'
    else 'feature'
  end
$$;
grant execute on function public.settings_column_kind(text) to authenticated;

-- the settings tables the owner controls (add a table here when a new feature gets its own settings table)
create or replace function public.owner_controlled_settings_tables()
returns text[] language sql immutable as $$
  select array['quiz_settings', 'survey_settings', 'practice_settings', 'induction_settings', 'pt_settings', 'calling_app_settings', 'company_backup_settings']
$$;
grant execute on function public.owner_controlled_settings_tables() to authenticated;

-- everything the owner needs to draw the settings screen for one company: per table, the feature columns, their type, their rules and current values
create or replace function public.platform_company_settings(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t text;
  result jsonb := '[]'::jsonb;
  cols jsonb;
  checks jsonb;
  vals jsonb;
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
    -- a company that never saved these settings is on the defaults: write that default row so the owner sees (and can change) the real values
    execute format('insert into public.%I (company_id) values ($1) on conflict (company_id) do nothing', t) using p_company;
    execute format('select to_jsonb(s) from public.%I s where s.company_id = $1', t) into vals using p_company;
    result := result || jsonb_build_array(jsonb_build_object('table', t, 'columns', cols, 'checks', checks, 'values', vals));
  end loop;
  return result;
end $$;
revoke all on function public.platform_company_settings(uuid) from public, anon;
grant execute on function public.platform_company_settings(uuid) to authenticated;

-- change ONE feature setting of one company (creates the company's settings row with the defaults first if it has none yet)
create or replace function public.platform_set_company_setting(p_company uuid, p_table text, p_column text, p_value jsonb)
returns void language plpgsql security definer set search_path = public as $$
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
  if not exists (select 1 from public.companies where id = p_company) then
    raise exception 'Unknown company.' using errcode = '22023';
  end if;
  execute format('insert into public.%I (company_id) values ($1) on conflict (company_id) do nothing', p_table) using p_company;
  execute format('update public.%I t set %I = (jsonb_populate_record(null::public.%I, jsonb_build_object(%L, $1::jsonb))).%I, updated_at = now() where t.company_id = $2',
                 p_table, p_column, p_table, p_column, p_column)
    using p_value, p_company;
end $$;
revoke all on function public.platform_set_company_setting(uuid, text, text, jsonb) from public, anon;
grant execute on function public.platform_set_company_setting(uuid, text, text, jsonb) to authenticated;
