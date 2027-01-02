-- Rollback for 20270102100000_content_designs.sql. WARNING: deletes every saved design (pages that used one are not affected).
drop table if exists public.content_designs;
