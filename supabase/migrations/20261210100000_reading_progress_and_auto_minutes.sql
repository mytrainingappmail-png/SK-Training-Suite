-- ============================================================================
-- 1) reading_progress: which PARTS of a long section an employee has already opened, so the ticks and "x of y read" stay
--    when they come back. content_key = 'lesson:<id>' | 'induction:<section id>' | 'project:<section id>'.
--    Each person sees and writes only their own rows.
-- 2) lessons.duration_manual: false = the reading time of a reading lesson follows its text automatically,
--    true = somebody typed the minutes, keep them.
-- 3) The reading speed used for the automatic time is a platform text the owner can change.
-- ============================================================================

create or replace function public.my_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.employees where auth_user_id = auth.uid() limit 1
$$;
revoke all on function public.my_employee_id() from public, anon;
grant execute on function public.my_employee_id() to authenticated;

create table if not exists public.reading_progress (
  employee_id  uuid not null default public.my_employee_id() references public.employees(id) on delete cascade,
  content_key  text not null,
  part_id      text not null,
  read_at      timestamptz not null default now(),
  primary key (employee_id, content_key, part_id),
  constraint reading_progress_key_len  check (char_length(content_key) between 1 and 80),
  constraint reading_progress_part_len check (char_length(part_id) between 1 and 80)
);

alter table public.reading_progress enable row level security;

drop policy if exists reading_progress_own_select on public.reading_progress;
create policy reading_progress_own_select on public.reading_progress
  for select to authenticated using (employee_id = public.my_employee_id());

drop policy if exists reading_progress_own_insert on public.reading_progress;
create policy reading_progress_own_insert on public.reading_progress
  for insert to authenticated with check (employee_id = public.my_employee_id());

revoke all on public.reading_progress from anon;
grant select, insert on public.reading_progress to authenticated;

alter table public.lessons add column if not exists duration_manual boolean not null default false;

insert into public.platform_texts (key, value)
values ('reading_words_per_minute', '200')
on conflict (key) do nothing;
