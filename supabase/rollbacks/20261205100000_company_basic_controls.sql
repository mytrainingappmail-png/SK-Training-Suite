-- Undo 20261205100000_company_basic_controls.sql: re-run the guard_feature_settings function of 20261203100000_new_company_template.sql
-- (it locks every feature setting for every company again), then:
drop function if exists public.settings_column_platform_only(text, text);
drop function if exists public.company_settings_locked(uuid);
alter table public.companies drop column if exists settings_locked;
