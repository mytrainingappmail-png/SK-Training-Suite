-- Market Analytics: ONE master copy, owned by the platform owner (the company flagged is_platform_operator, i.e. PLATFORM).
--  * Only the owner can add / change / delete market data. No other company can write any more.
--  * Every company that has the Market Analytics add-on switched on reads the owner's data live, so a change the owner makes
--    shows in every company at once (there is nothing to copy or sync).
--  * The attribution note (footer of the dashboard) is the owner's too.
-- The old per-company rows are NOT deleted; they simply stop being used.
-- Also brings the owner's company the master-type content that only RMT001 had (scripts, categories, Calling App dispositions).

-- 1) the owner gets the data that so far lived in RMT001 (13 cities x 6 quarters); never overwrites
insert into public.market_data_entries (
  company_id, city_name, state_name, year, quarter, segment, trend, avg_rate, rental_avg, demand_index, supply_index,
  bhk_demand, price_segment, micromarkets, price_index, created_by, created_by_name
)
select p.id, m.city_name, m.state_name, m.year, m.quarter, m.segment, m.trend, m.avg_rate, m.rental_avg, m.demand_index, m.supply_index,
       m.bhk_demand, m.price_segment, m.micromarkets, m.price_index, null, 'Copied from RMT001 when the owner became the master'
from public.market_data_entries m
join public.companies src on src.id = m.company_id and src.company_code = 'RMT001'
cross join (select id from public.companies where is_platform_operator order by created_at limit 1) p
on conflict (company_id, city_name, year, quarter) do nothing;

-- 2) who is the owner company
create or replace function public.market_master_company_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.companies where is_platform_operator order by created_at limit 1
$$;
grant execute on function public.market_master_company_id() to authenticated;

-- 3) the owner's attribution note, readable by every company that has the add-on
create or replace function public.market_master_source_note()
returns text language sql stable security definer set search_path = public as $$
  select c.market_analytics_source_note
  from public.companies c
  where c.id = public.market_master_company_id()
    and exists (select 1 from public.companies me where me.id = public.current_employee_company_id() and (me.market_analytics_enabled or me.is_platform_operator))
$$;
grant execute on function public.market_master_source_note() to authenticated;

-- 4) rows: everybody (with the add-on) reads the owner's rows; only the owner company writes
drop policy if exists market_data_entries_company_scoped on public.market_data_entries;
drop policy if exists market_data_entries_master_read on public.market_data_entries;
drop policy if exists market_data_entries_owner_insert on public.market_data_entries;
drop policy if exists market_data_entries_owner_update on public.market_data_entries;
drop policy if exists market_data_entries_owner_delete on public.market_data_entries;

create policy market_data_entries_master_read on public.market_data_entries
  for select using (
    company_id = public.market_master_company_id()
    and exists (select 1 from public.companies me where me.id = public.current_employee_company_id() and (me.market_analytics_enabled or me.is_platform_operator))
  );
create policy market_data_entries_owner_insert on public.market_data_entries
  for insert with check (company_id = public.current_employee_company_id() and public.current_company_is_platform_operator());
create policy market_data_entries_owner_update on public.market_data_entries
  for update using (company_id = public.current_employee_company_id() and public.current_company_is_platform_operator())
  with check (company_id = public.current_employee_company_id() and public.current_company_is_platform_operator());
create policy market_data_entries_owner_delete on public.market_data_entries
  for delete using (company_id = public.current_employee_company_id() and public.current_company_is_platform_operator());

-- 5) master-type content that RMT001 had and the owner company did not (added only when missing, nothing is changed or removed)
do $$
declare
  o uuid := (select id from public.companies where is_platform_operator order by created_at limit 1);
  r uuid := (select id from public.companies where company_code = 'RMT001');
begin
  if o is null or r is null then return; end if;

  insert into public.scripts (company_id, title, content, watermark_enabled, watermark_text, active)
  select o, s.title, s.content, s.watermark_enabled, s.watermark_text, s.active
  from public.scripts s
  where s.company_id = r
    and not exists (select 1 from public.scripts x where x.company_id = o and x.title = s.title);

  insert into public.course_categories (company_id, category_name, description, icon, display_order, active)
  select o, c.category_name, c.description, c.icon, c.display_order, c.active
  from public.course_categories c
  where c.company_id = r
    and not exists (select 1 from public.course_categories x where x.company_id = o and x.category_name = c.category_name);

  insert into public.real_estate_project_categories (company_id, category_name, description, active)
  select o, c.category_name, c.description, c.active
  from public.real_estate_project_categories c
  where c.company_id = r
    and not exists (select 1 from public.real_estate_project_categories x where x.company_id = o and x.category_name = c.category_name);

  insert into public.calling_app_dispositions (company_id, label, color, outcome_type, sort_order, is_active)
  select o, d.label, d.color, d.outcome_type, d.sort_order, d.is_active
  from public.calling_app_dispositions d
  where d.company_id = r
    and not exists (select 1 from public.calling_app_dispositions x where x.company_id = o and x.label = d.label);

  insert into public.calling_app_settings (company_id, auto_distribute_enabled, auto_distribute_batch_size)
  select o, s.auto_distribute_enabled, s.auto_distribute_batch_size
  from public.calling_app_settings s
  where s.company_id = r
  on conflict (company_id) do nothing;
end $$;
