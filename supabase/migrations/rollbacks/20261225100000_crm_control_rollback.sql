-- Undoes 20261225100000_crm_control.sql (removes approval requests, document records and automation settings; export them first).
-- Afterwards run again the functions _crm_on_owner_change, _crm_run_reminders and crm_set_stage (and the
-- crm_leads_owner_alert trigger) from 20261224100000. Files already uploaded stay in the crm-documents bucket.
select cron.unschedule('crm-rescore') where exists (select 1 from cron.job where jobname = 'crm-rescore');
drop function if exists public._crm_rescore_all();
drop trigger if exists crm_leads_score on public.crm_leads;
drop trigger if exists crm_activities_after on public.crm_activities;
drop trigger if exists crm_tasks_after on public.crm_tasks;
drop policy if exists crm_documents_read on storage.objects;
drop policy if exists crm_documents_add on storage.objects;
drop function if exists public.crm_request_lost(uuid, jsonb);
drop function if exists public.crm_decide_lost(uuid, boolean, text);
drop function if exists public.crm_add_lead(jsonb);
drop function if exists public.crm_edit_note(uuid, text);
drop function if exists public.crm_add_document(uuid, text, text, bigint);
drop function if exists public.crm_save_automation(text, boolean, int);
drop function if exists public.crm_save_scoring(jsonb, uuid[]);
drop function if exists public._crm_on_lead_scored();
drop function if exists public._crm_on_activity();
drop function if exists public._crm_on_task();
drop function if exists public._crm_auto_assign(uuid);
drop function if exists public._crm_rescore(uuid);
drop function if exists public._crm_score(uuid);
drop table if exists public.crm_documents, public.crm_lost_requests, public.crm_automation_rules;
alter table public.crm_leads drop column if exists score, drop column if exists lost_pending, drop column if exists last_activity_at,
  drop column if exists inactive_flagged_at, drop column if exists untouched_alerted_at, drop column if exists high_intent_alerted_at;
alter table public.crm_settings drop column if exists score_weights, drop column if exists auto_assign_ids, drop column if exists auto_assign_next;
drop function if exists public._crm_tell_leader(uuid, uuid, uuid, text, text, text);
drop function if exists public._crm_leader(uuid, uuid);
drop function if exists public._crm_rule_hours(uuid, text, int);
drop function if exists public._crm_rule(uuid, text);
