-- ============================================================================
-- PLATFORM TEXTS - small pieces of wording on employee screens that the platform owner can change without any code
-- (first one: the line above the part cards, "This topic is divided into {count} parts · about {minutes} minutes").
--
-- One set for every company (no company_id). Everybody can READ; only the platform operator can write
-- (the same rule as info tips / plans / discount codes).
-- ============================================================================

create table if not exists public.platform_texts (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now(),
  constraint platform_texts_key_len   check (char_length(key) between 1 and 60),
  constraint platform_texts_value_len check (char_length(btrim(value)) between 1 and 200)
);

alter table public.platform_texts enable row level security;

drop policy if exists platform_texts_read on public.platform_texts;
create policy platform_texts_read on public.platform_texts
  for select to anon, authenticated using (true);

drop policy if exists platform_texts_insert on public.platform_texts;
create policy platform_texts_insert on public.platform_texts
  for insert to authenticated with check (public.current_company_is_platform_operator());

drop policy if exists platform_texts_update on public.platform_texts;
create policy platform_texts_update on public.platform_texts
  for update to authenticated
  using (public.current_company_is_platform_operator())
  with check (public.current_company_is_platform_operator());

drop policy if exists platform_texts_delete on public.platform_texts;
create policy platform_texts_delete on public.platform_texts
  for delete to authenticated using (public.current_company_is_platform_operator());

revoke all on public.platform_texts from anon;
grant select on public.platform_texts to anon;
grant select, insert, update, delete on public.platform_texts to authenticated;

insert into public.platform_texts (key, value)
values ('parts_heading', 'This topic is divided into {count} parts · about {minutes} minutes')
on conflict (key) do nothing;
