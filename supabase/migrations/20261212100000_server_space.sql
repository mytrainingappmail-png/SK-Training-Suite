-- ============================================================================
-- SERVER SPACE (platform owner only): how much database and file space is used, how much is left, and an alarm.
--   * platform_server_usage()  - the numbers, measured live
--   * server_usage_settings    - the plan's limits, the warning levels and where to email the alarm (one row)
--   * a daily job calls the server-usage-alert function, which emails when a level is crossed
-- The limits start at Supabase's free plan (500 MB database, 1 GB files) - the owner changes them to match their plan.
-- ============================================================================

create table if not exists public.server_usage_settings (
  id                boolean primary key default true check (id),
  database_limit_mb integer not null default 500   check (database_limit_mb between 1 and 100000000),
  files_limit_mb    integer not null default 1024  check (files_limit_mb between 1 and 100000000),
  warn_percent      integer not null default 70    check (warn_percent between 1 and 99),
  critical_percent  integer not null default 90    check (critical_percent between 2 and 100),
  alert_email       text    not null default ''    check (char_length(alert_email) <= 200),
  last_alert_level  integer not null default 0,
  last_alert_at     timestamptz,
  updated_at        timestamptz not null default now()
);
insert into public.server_usage_settings (id) values (true) on conflict (id) do nothing;

alter table public.server_usage_settings enable row level security;

drop policy if exists server_usage_settings_owner_select on public.server_usage_settings;
create policy server_usage_settings_owner_select on public.server_usage_settings
  for select to authenticated using (public.current_company_is_platform_operator());

drop policy if exists server_usage_settings_owner_update on public.server_usage_settings;
create policy server_usage_settings_owner_update on public.server_usage_settings
  for update to authenticated
  using (public.current_company_is_platform_operator())
  with check (public.current_company_is_platform_operator());

revoke all on public.server_usage_settings from anon;
grant select, update on public.server_usage_settings to authenticated;

create or replace function public.platform_server_usage()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not (coalesce(auth.role(), '') = 'service_role' or coalesce(public.current_company_is_platform_operator(), false)) then
    raise exception 'Only the platform owner can see the server space.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'files_bytes', (select coalesce(sum(nullif(o.metadata ->> 'size', '')::bigint), 0) from storage.objects o),
    'files_count', (select count(*) from storage.objects),
    'buckets', (select coalesce(jsonb_agg(jsonb_build_object('name', x.bucket_id, 'bytes', x.bytes, 'files', x.files) order by x.bytes desc), '[]'::jsonb)
                  from (select o.bucket_id, coalesce(sum(nullif(o.metadata ->> 'size', '')::bigint), 0) as bytes, count(*) as files
                          from storage.objects o group by o.bucket_id) x),
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('name', y.name, 'bytes', y.bytes) order by y.bytes desc), '[]'::jsonb)
                 from (select c.relname as name, pg_total_relation_size(c.oid) as bytes
                         from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = 'public' and c.relkind = 'r'
                        order by pg_total_relation_size(c.oid) desc limit 6) y)
  );
end $$;
revoke all on function public.platform_server_usage() from public, anon;
grant execute on function public.platform_server_usage() to authenticated, service_role;

-- every morning (03:45 UTC = 09:15 India); needs the same stored service key as the other daily jobs
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'server-space-daily-check';
    perform cron.schedule(
      'server-space-daily-check',
      '45 3 * * *',
      $job$
      select net.http_post(
        url := 'https://psxbxbbspkteiczojajh.supabase.co/functions/v1/server-usage-alert',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'license_scheduler_service_role_key')
        ),
        body := '{}'::jsonb
      );
      $job$
    );
  end if;
end $$;
