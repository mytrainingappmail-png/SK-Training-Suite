-- Undo 20261202100000_parent_child_rights.sql
drop function if exists public.platform_set_setting_all_companies(text, text, jsonb);
do $$
declare t text;
begin
  foreach t in array (public.owner_controlled_settings_tables() || array['company_modules', 'market_data_entries']) loop
    execute format('drop trigger if exists trg_audit_row_change on public.%I', t);
  end loop;
end $$;
-- (guard_companies_columns is left as it is: re-adding market_analytics_source_note to the allowed list would hand the note back to the companies)
