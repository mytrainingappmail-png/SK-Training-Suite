-- Removes the platform owner's Recycle Bin. Anything still in the bin is lost.
do $$
declare t text;
begin
  for t in select c.relname from pg_trigger g join pg_class c on c.oid = g.tgrelid where g.tgname = 'trg_content_bin' loop
    execute format('drop trigger trg_content_bin on public.%I', t);
  end loop;
end $$;
drop function if exists public.restore_content_bin(uuid);
drop function if exists public.purge_content_bin();
drop function if exists public.content_bin_capture();
drop table if exists public.content_bin_rows;
drop table if exists public.content_bin_items;
-- _backup_skip_tables() may stay: naming tables that no longer exist does nothing.
