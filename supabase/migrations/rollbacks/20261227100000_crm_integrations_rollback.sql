-- Undoes 20261227100000_crm_integrations.sql. Website forms stop working at once; saved message templates are removed.
-- Leads that already came in from a website stay.
drop function if exists public.crm_intake(text, jsonb, boolean);
drop function if exists public.crm_set_website_form(boolean);
drop function if exists public.crm_new_website_key();
drop function if exists public.crm_save_template(uuid, jsonb);
drop function if exists public.crm_list_templates();
drop function if exists public._crm_seed_templates(uuid);
drop table if exists public.crm_web_intake, public.crm_intake_log, public.crm_templates;
