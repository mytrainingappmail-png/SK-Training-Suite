-- Rollback: removes per-person preferences. The app falls back to its local (same-browser) copy.
drop trigger if exists trg_user_preferences_touch on public.user_preferences;
drop function if exists public._user_preferences_touch();
drop table if exists public.user_preferences;
notify pgrst, 'reload schema';
