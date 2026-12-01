-- Undo 20261203200000_create_course_for_days.sql (courses already made with it stay).
drop function if exists public.create_course_for_days(text, uuid[]);
