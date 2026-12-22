-- Undoes 20261224100000_crm_pipeline_activities.sql. Removes activities, tasks and alerts (export them first if needed).
-- Afterwards run the "What the app calls" part of 20261223100000 again to restore the phase 1 get_crm_access,
-- crm_set_stage and _crm_seed.
select cron.unschedule('crm-reminders') where exists (select 1 from cron.job where jobname = 'crm-reminders');
drop trigger if exists crm_leads_owner_alert on public.crm_leads;
drop trigger if exists crm_leads_follow_up_reset on public.crm_leads;
drop function if exists public._crm_on_owner_change();
drop function if exists public._crm_on_follow_up_change();
drop function if exists public._crm_run_reminders();
drop function if exists public.crm_log_activity(uuid, jsonb);
drop function if exists public.crm_save_task(uuid, uuid, jsonb);
drop function if exists public.crm_close_task(uuid, text, text);
drop function if exists public.crm_save_visit_rule(boolean);
drop function if exists public.get_crm_pipeline(uuid[]);
drop function if exists public.crm_mark_alerts_read(bigint);
drop function if exists public._crm_advance(uuid, text);
drop function if exists public._crm_notify(uuid, uuid, uuid, text, text, text);
drop table if exists public.crm_notifications, public.crm_tasks, public.crm_activities;
drop index if exists public.crm_stages_code;
alter table public.crm_stages drop column if exists code;
alter table public.crm_settings drop column if exists require_visit_for_completed;
alter table public.crm_leads drop column if exists follow_up_alerted_at;
