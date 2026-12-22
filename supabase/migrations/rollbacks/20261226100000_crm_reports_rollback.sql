-- Undoes 20261226100000_crm_reports.sql (removes the export log; export it first if needed).
drop function if exists public.get_crm_owner_overview();
drop function if exists public.crm_save_export_role(text);
drop function if exists public.crm_log_export(text, int, jsonb);
drop function if exists public.crm_people_org();
drop function if exists public.get_crm_dashboard(jsonb);
drop function if exists public.crm_filter_leads(jsonb);
drop function if exists public.crm_in_segment(public.crm_leads, text);
drop table if exists public.crm_export_log;
alter table public.crm_settings drop column if exists export_role;
