-- Undo 20261203100000_new_company_template.sql: new companies are no longer pre-filled from the owner's template.
-- ORDER MATTERS: first re-run 20261201200000_owner_company_controls.sql and 20261201300000_lock_feature_settings.sql (they restore the earlier bodies of the functions this file replaced), then run the lines below.
-- (platform_company_settings / platform_set_company_setting / guard_feature_settings keep their newer bodies; re-run 20261201200000 and 20261201300000 to restore the earlier ones if wanted.)
drop trigger if exists trg_company_settings_rows on public.companies;
drop function if exists public.trg_company_settings_rows();
drop function if exists public.ensure_company_settings_rows(uuid);
drop function if exists public.apply_settings_template(text, uuid);
drop function if exists public.settings_template_values(text);
drop function if exists public.settings_default_values(text);
drop table if exists public.platform_setting_defaults;
