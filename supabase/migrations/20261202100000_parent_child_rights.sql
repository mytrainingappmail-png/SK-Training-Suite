-- Parent / child rights, finishing touches. The platform owner is the PARENT; every company is a CHILD.
--  * Parent: the software, plans & licences, which modules a company has, every feature rule, the master market data, the website / theme / legal,
--    and a view of every change made to those. Child: its own people, content, data and look.
-- 1) the company record: the market-data attribution note is the parent's now (it lives with the master data), so a company cannot write it any more
-- 2) every change to a feature setting, to a company's modules and to the master market data is written to the audit log (who, what, before / after)
-- 3) the parent can apply one feature setting to ALL companies in one step

create or replace function public.guard_companies_columns()
returns trigger language plpgsql set search_path = public as $$
declare
  v_allowed text[] := array[
    'company_name','short_name','legal_name','website','email','phone','logo','favicon',
    'address','city','state','country','pincode','gst_number','pan_number','timezone',
    'currency','language','theme','updated_at','login_logo_url','app_icon_url','cards_per_page',
    'admin_console_bg_color','admin_console_button_color','admin_console_border_color',
    'sidebar_name_position','sidebar_menu_order',
    'default_watermark_enabled','default_watermark_text','default_watermark_orientation',
    'default_watermark_opacity','default_no_copy'
  ];
begin
  if current_user in ('authenticated', 'anon') and not current_company_is_platform_operator() then
    if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
      raise exception 'Only the platform operator can change this company setting.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array (public.owner_controlled_settings_tables() || array['company_modules', 'market_data_entries']) loop
    execute format('drop trigger if exists trg_audit_row_change on public.%I', t);
    execute format('create trigger trg_audit_row_change after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t);
  end loop;
end $$;

create or replace function public.platform_set_setting_all_companies(p_table text, p_column text, p_value jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare c record; n integer := 0;
begin
  if not public.current_company_is_platform_operator() then
    raise exception 'Only the platform owner can change company settings.' using errcode = '42501';
  end if;
  for c in select id from public.companies order by created_at loop
    perform public.platform_set_company_setting(c.id, p_table, p_column, p_value);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.platform_set_setting_all_companies(text, text, jsonb) from public, anon;
grant execute on function public.platform_set_setting_all_companies(text, text, jsonb) to authenticated;
