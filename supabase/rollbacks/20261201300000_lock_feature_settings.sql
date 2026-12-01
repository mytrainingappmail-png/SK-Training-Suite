-- Undo 20261201300000_lock_feature_settings.sql: companies can change their feature settings again.
do $$
declare t text;
begin
  foreach t in array public.owner_controlled_settings_tables() loop
    execute format('drop trigger if exists trg_guard_feature_settings on public.%I', t);
  end loop;
end $$;
drop function if exists public.guard_feature_settings();
