-- Undo 20261201100000_market_data_owner_master.sql: every company manages its own market data again (the old per-company rows were never deleted).
-- The rows copied into the owner company and the scripts / categories / dispositions added to it are left in place (they are the owner's own data now).
drop policy if exists market_data_entries_master_read on public.market_data_entries;
drop policy if exists market_data_entries_owner_insert on public.market_data_entries;
drop policy if exists market_data_entries_owner_update on public.market_data_entries;
drop policy if exists market_data_entries_owner_delete on public.market_data_entries;
create policy market_data_entries_company_scoped on public.market_data_entries
  for all using (company_id = current_employee_company_id())
  with check (company_id = current_employee_company_id());
drop function if exists public.market_master_source_note();
drop function if exists public.market_master_company_id();
