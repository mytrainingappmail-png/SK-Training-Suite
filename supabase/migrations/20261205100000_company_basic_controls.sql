-- Basic day-to-day controls belong to the COMPANY again (answer paper, live ranks, join mode, targets, induction rules ...).
-- The platform owner keeps: the things that cost the platform (AI practice daily limit, how many backups are stored), everything about
-- plans / modules / the software, and - when needed - a LOCK per company, after which only the owner can change that company's settings
-- (from Company Controls).

alter table public.companies add column if not exists settings_locked boolean not null default false;
-- (companies cannot write this column: guard_companies_columns allows a company only its branding / profile columns)

create or replace function public.company_settings_locked(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.settings_locked from public.companies c where c.id = p_company), false)
$$;
revoke all on function public.company_settings_locked(uuid) from public, anon;
grant execute on function public.company_settings_locked(uuid) to authenticated;

-- settings only the owner may change even when a company is not locked (they cost the platform money or storage)
create or replace function public.settings_column_platform_only(p_table text, p_column text)
returns boolean language sql immutable as $$
  select (p_table = 'practice_settings' and p_column = 'daily_limit')
      or (p_table = 'company_backup_settings' and p_column = 'keep_count')
$$;
grant execute on function public.settings_column_platform_only(text, text) to authenticated;

create or replace function public.guard_feature_settings()
returns trigger language plpgsql set search_path = public as $$
declare
  k text;
  had_row boolean;
  locked boolean;
  standard jsonb;
  patch jsonb := '{}'::jsonb;
begin
  if current_user not in ('authenticated', 'anon') or public.current_company_is_platform_operator() then
    return new;
  end if;
  locked := public.company_settings_locked((to_jsonb(new) ->> 'company_id')::uuid);

  if tg_op = 'UPDATE' then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if public.settings_column_kind(k) = 'feature'
         and (locked or public.settings_column_platform_only(tg_table_name, k))
         and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception 'This setting is controlled by the platform owner and cannot be changed by the company.' using errcode = '42501';
      end if;
    end loop;
    return new;
  end if;

  execute format('select exists (select 1 from public.%I x where x.company_id = $1)', tg_table_name) into had_row using (to_jsonb(new) ->> 'company_id')::uuid;
  if had_row then return new; end if;

  -- a brand-new row: what the company may not decide starts on the standard (defaults + the owner's template)
  standard := public.settings_default_values(tg_table_name) || public.settings_template_values(tg_table_name);
  for k in select key from jsonb_each(standard) loop
    if locked or public.settings_column_platform_only(tg_table_name, k) then
      patch := patch || jsonb_build_object(k, standard -> k);
    end if;
  end loop;
  return jsonb_populate_record(new, patch);
end $$;
