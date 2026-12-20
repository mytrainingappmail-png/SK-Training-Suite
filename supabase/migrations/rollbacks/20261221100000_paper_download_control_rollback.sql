drop function if exists public.quiz_paper_download_allowed(uuid);
alter table public.quizzes drop column if exists paper_download;
alter table public.quiz_settings drop column if exists paper_download;
