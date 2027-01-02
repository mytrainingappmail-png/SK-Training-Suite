-- "My designs" (owner request 2027-01-02): a writer saves a box, table or part of a page and uses it again.
-- One list per company. Nothing existing is changed; the company backup picks the table up by its company_id.

create table if not exists public.content_designs (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null default public.current_employee_company_id() references public.companies(id) on delete cascade,
  created_by  uuid default auth.uid(),
  name        text not null,
  html        text not null,
  created_at  timestamptz not null default now(),
  constraint content_designs_name_len check (char_length(btrim(name)) between 1 and 60),
  constraint content_designs_html_len check (char_length(html) between 1 and 200000)
);

create index if not exists content_designs_company_idx on public.content_designs (company_id, created_at desc);

alter table public.content_designs enable row level security;

drop policy if exists content_designs_read on public.content_designs;
create policy content_designs_read on public.content_designs
  for select to authenticated using (company_id = public.current_employee_company_id());

drop policy if exists content_designs_insert on public.content_designs;
create policy content_designs_insert on public.content_designs
  for insert to authenticated
  with check (company_id = public.current_employee_company_id() and created_by = auth.uid());

-- only the person who saved it, or the company admin
drop policy if exists content_designs_delete on public.content_designs;
create policy content_designs_delete on public.content_designs
  for delete to authenticated
  using (company_id = public.current_employee_company_id()
         and (created_by = auth.uid() or public.current_employee_is_company_admin()));

revoke all on public.content_designs from anon, authenticated;
grant select, insert, delete on public.content_designs to authenticated;
