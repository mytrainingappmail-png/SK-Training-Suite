-- Removes the Lead CRM completely, INCLUDING every lead, note and import. Take a backup first.
drop table if exists public.crm_import_rows, public.crm_import_batches, public.crm_notes, public.crm_lead_history,
  public.crm_leads, public.crm_options, public.crm_stages, public.crm_settings, public.crm_members cascade;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'crm\_%' or p.proname like '\_crm\_%' or p.proname in ('get_crm_access', 'list_crm_people', 'get_crm_stage_counts'))
  loop
    execute format('drop function if exists %s cascade', f.sig);
  end loop;
end $$;
delete from company_modules where module_key = 'crm';
delete from app_modules where key = 'crm';
