-- ============================================================================
-- user_preferences - small per-person settings that must follow the person to any device / browser
--   (e.g. the admin Dashboard's custom Quick Actions, the last wording used for a "test pending" reminder).
--   One row per person per setting. Only the person can read or change their own rows.
--   The app keeps a local copy too, so if this table is missing or the person is on the legacy login, nothing breaks.
-- ============================================================================

create table if not exists public.user_preferences (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pref_key   text not null check (char_length(pref_key) between 1 and 100),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, pref_key)
);

alter table public.user_preferences enable row level security;

drop policy if exists user_preferences_own on public.user_preferences;
create policy user_preferences_own on public.user_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.user_preferences from anon;
grant select, insert, update, delete on public.user_preferences to authenticated;

-- keep updated_at current on every change
create or replace function public._user_preferences_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_user_preferences_touch on public.user_preferences;
create trigger trg_user_preferences_touch before update on public.user_preferences
  for each row execute function public._user_preferences_touch();

notify pgrst, 'reload schema';
