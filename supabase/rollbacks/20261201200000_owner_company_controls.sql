-- Undo 20261201200000_owner_company_controls.sql: removes the owner's Company Controls functions (settings themselves are untouched).
drop function if exists public.platform_set_company_setting(uuid, text, text, jsonb);
drop function if exists public.platform_company_settings(uuid);
drop function if exists public.owner_controlled_settings_tables();
drop function if exists public.settings_column_kind(text);
