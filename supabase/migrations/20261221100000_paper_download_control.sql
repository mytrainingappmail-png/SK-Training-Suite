-- Live Quiz: may a trainee DOWNLOAD their answer paper (the review of every question) as a PDF?
-- Admin control, no hard-coded rule: the company default is in Quiz Settings (quiz_settings.paper_download, on to begin with),
-- and a single quiz can choose differently (quizzes.paper_download: null = follow the default). Only the download is controlled
-- here; whether the paper itself is shown is still the existing "answer paper" setting (release / auto / off).

alter table public.quiz_settings add column if not exists paper_download boolean not null default true;
alter table public.quizzes add column if not exists paper_download boolean;

-- The trainee's screen asks this once. Only a participant of that session gets an answer (others get nothing = no).
create or replace function public.quiz_paper_download_allowed(p_session_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(q.paper_download, s.paper_download, true)
  from quiz_sessions sess
  join quizzes q on q.id = sess.quiz_id
  left join quiz_settings s on s.company_id = sess.company_id
  where sess.id = p_session_id
    and exists (select 1 from quiz_participants qp where qp.session_id = sess.id and qp.auth_user_id = auth.uid());
$$;
revoke all on function public.quiz_paper_download_allowed(uuid) from public, anon;
grant execute on function public.quiz_paper_download_allowed(uuid) to authenticated;
