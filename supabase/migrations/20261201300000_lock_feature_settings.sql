-- Company Controls, step 2: a company can no longer change how a FEATURE behaves. On the feature-settings tables (see
-- owner_controlled_settings_tables) only the platform owner may change a 'feature' column; every company can still save its own 'content'
-- columns (names, logos, wording, colours, music files - see settings_column_kind). The owner changes feature columns through Company Controls
-- (a SECURITY DEFINER function, so it passes), and background jobs / edge functions (service role) are not affected.
--
-- A company's very first save (the row does not exist yet) is allowed, but its feature columns are set to the standard defaults,
-- so a company can never start itself on non-standard rules either.

create or replace function public.guard_feature_settings()
returns trigger language plpgsql set search_path = public as $$
declare
  c record;
  k text;
  patch jsonb := '{}'::jsonb;
  d jsonb;
  had_row boolean;
begin
  -- only people signed in through the app are held to this; service role, SQL editor and SECURITY DEFINER functions are not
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

  -- INSERT. If the company already has its row this is only the first half of an "upsert": leave it, the UPDATE half is checked above.
  execute format('select exists (select 1 from public.%I x where x.company_id = $1)', tg_table_name) into had_row using (to_jsonb(new) ->> 'company_id')::uuid;
  if had_row then return new; end if;

  -- a brand-new row: feature columns start on the standard defaults
  for c in
    select column_name, column_default from information_schema.columns
    where table_schema = 'public' and table_name = tg_table_name
  loop
    if public.settings_column_kind(c.column_name) = 'feature' then
      if c.column_default is null then
        patch := patch || jsonb_build_object(c.column_name, null);
      else
        execute 'select to_jsonb((' || c.column_default || '))' into d;
        patch := patch || jsonb_build_object(c.column_name, d);
      end if;
    end if;
  end loop;
  return jsonb_populate_record(new, patch);
end $$;

do $$
declare t text;
begin
  foreach t in array public.owner_controlled_settings_tables() loop
    execute format('drop trigger if exists trg_guard_feature_settings on public.%I', t);
    execute format('create trigger trg_guard_feature_settings before insert or update on public.%I for each row execute function public.guard_feature_settings()', t);
  end loop;
end $$;
