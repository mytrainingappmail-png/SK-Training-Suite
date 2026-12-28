-- "Result on trainee screen: ON/OFF" on the running quiz / exam screen (owner request 2026-12-28).
-- Quiz: ON by default (as before). OFF hides score, rank, right/wrong, answer paper and certificate from trainees.
-- Exam: results stay private until shared (as before). ON shares them by itself when the exam ends.

alter table public.quiz_sessions add column if not exists hide_trainee_result boolean not null default false;
alter table public.quiz_sessions add column if not exists reveal_before_hide boolean;
alter table public.exam_sessions add column if not exists release_when_finished boolean not null default false;

-- Exams with written answers are never shared by themselves: the trainer has to mark them first.
create or replace function public.release_exam_when_finished()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.release_when_finished and old.finished_at is null and new.finished_at is not null
     and not exists (select 1 from quiz_questions q where q.quiz_id = new.quiz_id and q.type = 'written' and not q.is_hidden) then
    new.results_released := true;
    new.results_released_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_release_exam_when_finished on public.exam_sessions;
create trigger trg_release_exam_when_finished before update of finished_at on public.exam_sessions
  for each row execute function public.release_exam_when_finished();

CREATE OR REPLACE FUNCTION public.get_my_result(p_session_id uuid)
 RETURNS TABLE(correct_count integer, total_questions integer, percent_correct integer, grade text, marks_obtained integer, total_marks integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_correct int;
  v_marks int;
  v_pass_pct int;
  v_improve_pct int;
  v_total int;
  v_total_marks int;
  v_pct int;
begin
  if exists (select 1 from quiz_sessions hs where hs.id = p_session_id and hs.hide_trainee_result) then raise exception 'Your result is not being shown.'; end if;
  select qp.correct_count, qp.marks_earned, qz.passing_score_pct, qz.improve_threshold_pct
    into v_correct, v_marks, v_pass_pct, v_improve_pct
  from quiz_participants qp
  join quiz_sessions qs on qs.id = qp.session_id
  join quizzes qz on qz.id = qs.quiz_id
  where qp.session_id = p_session_id and qp.auth_user_id = auth.uid();

  if v_correct is null then
    raise exception 'Not a participant in this session.';
  end if;

  select count(*), coalesce(sum(marks), 0)::int into v_total, v_total_marks
    from quiz_questions
   where quiz_id = (select qs2.quiz_id from quiz_sessions qs2 where qs2.id = p_session_id) and not is_hidden
     and quiz_in_set((select qp9.question_ids from quiz_participants qp9 where qp9.session_id = p_session_id and qp9.auth_user_id = auth.uid()), quiz_questions.id);
  -- marks unknown (older result without saved answers): the old count-based percentage
  v_pct := case
    when v_marks is null then case when v_total = 0 then 0 else round(100.0 * v_correct / v_total) end
    when v_total_marks = 0 then 0
    else round(100.0 * v_marks / v_total_marks)
  end;

  return query select
    v_correct, v_total, v_pct,
    case
      when v_pct >= v_pass_pct then 'PASS'
      when v_pct >= v_improve_pct then 'NEED_IMPROVEMENT'
      else 'FAIL'
    end,
    v_marks, v_total_marks;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_answer_review(p_session_id uuid)
 RETURNS TABLE(question_index integer, question_text text, explanation text, type text, option_id uuid, option_text text, is_correct boolean, was_chosen boolean, image_url text, target_x numeric, target_y numeric, target_radius numeric, click_x numeric, click_y numeric, hotspot_is_correct boolean, hotspot_zones jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_participant_id uuid;
  v_phase text;
  v_quiz_id uuid;
begin
  if exists (select 1 from quiz_sessions hs where hs.id = p_session_id and hs.hide_trainee_result) then raise exception 'Your result is not being shown.'; end if;
  select qp.id into v_participant_id from quiz_participants qp
  where qp.session_id = p_session_id and qp.auth_user_id = auth.uid();
  if v_participant_id is null then
    raise exception 'Not a participant in this session.';
  end if;

  select phase, quiz_id into v_phase, v_quiz_id from quiz_sessions where id = p_session_id;
  if v_phase <> 'ended' then
    raise exception 'Review is only available after the quiz ends.';
  end if;
  -- the paper (answer review) reaches a trainee only when the trainer has released it (or the quiz is set to show it automatically)
  if not public.quiz_paper_visible(p_session_id) then
    return;
  end if;

  return query
  select qq.display_order, qq.question_text, qq.explanation, qq.type,
    qo.id, qo.option_text, qo.is_correct,
    (qa.selected_option_id = qo.id),
    qq.image_url, qq.target_x, qq.target_y, qq.target_radius,
    qa.click_x, qa.click_y, qa.is_correct, qq.hotspot_zones
  from quiz_questions qq
  left join quiz_question_options qo on qo.question_id = qq.id
  left join quiz_answers qa on qa.question_id = qq.id and qa.participant_id = v_participant_id
  where qq.quiz_id = v_quiz_id and not qq.is_hidden
    and quiz_in_set((select qp9.question_ids from quiz_participants qp9 where qp9.id = v_participant_id), qq.id)
  order by qq.display_order, qo.display_order;
end;
$function$;

CREATE OR REPLACE FUNCTION public.issue_my_certificate(p_session_id uuid)
 RETURNS TABLE(id uuid, cert_number text, candidate_name text, quiz_title text, score_line text, template text, issued_at timestamp with time zone, company_name text, company_name_align text, cert_logo_url text, cert_logo_position text, cert_logo_scale integer, cert_watermark_type text, cert_watermark_text text, cert_watermark_image_url text, cert_title text, achievement_line text, signatory1_name text, signatory1_title text, signatory1_image_url text, signatory1_scale integer, signatory1_name_scale integer, signatory2_name text, signatory2_title text, signatory2_image_url text, signatory2_scale integer, signatory2_name_scale integer, signature_mode text, signature_align text, photo_enabled boolean, cert_photo_frame text, cert_award_seal text, candidate_photo_url text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rank_no int;
  v_ttl text;
  v_line text;
  v_tail text := 'PASS';
  v_rt jsonb;
  v_rts jsonb;
  v_rt_on boolean;
  v_participant_id uuid;
  v_company_id uuid;
  v_quiz_title text;
  v_display_name text;
  v_correct int;
  v_pass_pct int;
  v_total int;
  v_pct int;
  v_row_id uuid;
  v_cert record;
  v_eligibility text;
  v_company_display_name text;
  v_rank int;
  v_issue_certificate boolean;
begin
  if exists (select 1 from quiz_sessions hs where hs.id = p_session_id and hs.hide_trainee_result) then raise exception 'Your result is not being shown.'; end if;
  select qp.id, qs.company_id, qz.title, qp.display_name, coalesce(qp.marks_earned, qp.correct_count), greatest(qz.passing_score_pct, coalesce(qz.cert_min_pct, qz.passing_score_pct)), qz.issue_certificate
    into v_participant_id, v_company_id, v_quiz_title, v_display_name, v_correct, v_pass_pct, v_issue_certificate
  from quiz_participants qp
  join quiz_sessions qs on qs.id = qp.session_id
  join quizzes qz on qz.id = qs.quiz_id
  where qp.session_id = p_session_id and qp.auth_user_id = auth.uid();

  if v_participant_id is null then
    raise exception 'Not a participant in this session.';
  end if;

  if not coalesce(v_issue_certificate, true) then
    raise exception 'This quiz does not issue certificates.';
  end if;

  select (case when exists (select 1 from quiz_participants qp3 where qp3.id = v_participant_id and qp3.marks_earned is null) then count(*) else coalesce(sum(marks), 0) end)::int into v_total from quiz_questions where quiz_id = (select qs2.quiz_id from quiz_sessions qs2 where qs2.id = p_session_id) and not is_hidden and quiz_in_set((select qp4.question_ids from quiz_participants qp4 where qp4.id = v_participant_id), quiz_questions.id);
  v_pct := case when v_total = 0 then 0 else round(100.0 * v_correct / v_total) end;

  if v_pct < v_pass_pct then
    raise exception 'Certificates are given from % percent and above.', v_pass_pct;
  end if;

  select c.company_name into v_company_display_name from companies c where c.id = v_company_id;
  v_eligibility := public.quiz_effective_cert_eligibility((select qs9.quiz_id from quiz_sessions qs9 where qs9.id = p_session_id), v_company_id);
  select * into v_cert from quiz_cert_templates where company_id = v_company_id and is_active = true;

  select r.rnk into v_rank from (
    select qp2.id, rank() over (order by coalesce(qp2.marks_earned, qp2.correct_count)::numeric / nullif(quiz_participant_total(qp2.id), 0) desc nulls last, qp2.total_response_time_ms asc) as rnk
    from quiz_participants qp2 where qp2.session_id = p_session_id
  ) r where r.id = v_participant_id;

  if coalesce(v_eligibility, 'all_pass') = 'top1' and v_rank > 1 then
    raise exception 'Certificates go to the top-ranked participant only for this quiz.';
  elsif coalesce(v_eligibility, 'all_pass') = 'top2' and v_rank > 2 then
    raise exception 'Certificates go to the top 2 ranked participants for this quiz.';
  elsif coalesce(v_eligibility, 'all_pass') = 'top3' and v_rank > 3 then
    raise exception 'Certificates go to the top 3 ranked participants for this quiz.';
  end if;

  v_rt_on := null; v_rt := null;
  select s.rank_titles_enabled, s.rank_titles into v_rt_on, v_rts from quiz_settings s where s.company_id = v_company_id;
  if not found then v_rt_on := true; v_rts := public.default_rank_titles(); end if;
  v_rt := v_rts -> (v_rank - 1);
  if coalesce(v_rt_on, false) and v_rank between 1 and 3 and v_rt is not null and jsonb_typeof(v_rt) = 'object' and not exists (select 1 from quiz_sessions os where os.id = p_session_id and os.open_link_id is not null) then
    v_rank_no := v_rank;
    v_ttl := nullif(btrim(v_rt->>'cert_title'), '');
    v_line := nullif(btrim(v_rt->>'cert_line'), '');
    v_tail := coalesce(nullif(btrim(v_rt->>'cert_score'), ''), 'PASS');
  end if;

  select qc.id into v_row_id from quiz_certificates qc where qc.participant_id = v_participant_id;
  if v_row_id is null then
    insert into quiz_certificates (company_id, session_id, participant_id, cert_number, candidate_name, quiz_title, score_line, template, rank_no, title_override, achievement_override)
    values (
      v_company_id, p_session_id, v_participant_id,
      'CERT-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
      v_display_name, v_quiz_title, v_pct || '% — ' || v_tail,
      coalesce(v_cert.template, 'dark_elegant'), v_rank_no, v_ttl, v_line
    )
    returning quiz_certificates.id into v_row_id;
  end if;

  return query
  select
    qc.id, qc.cert_number, qc.candidate_name, qc.quiz_title, qc.score_line, qc.template, qc.issued_at,
    coalesce(v_cert.company_name, v_company_display_name, ''), coalesce(v_cert.company_name_align, 'center'),
    v_cert.logo_url, coalesce(v_cert.logo_position, 'top_center'), coalesce(v_cert.logo_scale, 100),
    coalesce(v_cert.watermark_type, 'none'), v_cert.watermark_text, v_cert.watermark_image_url,
    coalesce(qc.title_override, v_cert.title, 'Certificate of Achievement'),
    coalesce(qc.achievement_override, v_cert.achievement_line, 'has successfully completed'),
    v_cert.signatory1_name, v_cert.signatory1_title, v_cert.signatory1_image_url,
    coalesce(v_cert.signatory1_scale, 100), coalesce(v_cert.signatory1_name_scale, 100),
    v_cert.signatory2_name, v_cert.signatory2_title, v_cert.signatory2_image_url,
    coalesce(v_cert.signatory2_scale, 100), coalesce(v_cert.signatory2_name_scale, 100),
    coalesce(v_cert.signature_mode, 'both'), coalesce(v_cert.signature_align, 'center'),
    coalesce(v_cert.photo_enabled, false), coalesce(v_cert.photo_frame, 'circle'), coalesce(v_cert.award_seal, 'none'), qc.candidate_photo_url
  from quiz_certificates qc where qc.id = v_row_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_quiz_live_top(p_session_id uuid)
 RETURNS TABLE(rank integer, display_name text, is_me boolean, percent integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid;
  v_cfg jsonb;
  v_n integer;
  v_show_me boolean;
  v_first boolean;
  v_pct boolean;
begin
  if exists (select 1 from quiz_sessions hs where hs.id = p_session_id and hs.hide_trainee_result) then return; end if;
  select p.id into v_me from quiz_participants p where p.session_id = p_session_id and p.auth_user_id = auth.uid();
  if v_me is null then
    raise exception 'Not a participant in this session.';
  end if;

  v_cfg := quiz_effective_live_top(p_session_id);
  if not coalesce((v_cfg->>'enabled')::boolean, false) then
    return;
  end if;
  if not exists (select 1 from quiz_sessions s where s.id = p_session_id and s.phase in ('question', 'paused')) then
    return;
  end if;

  v_n := (v_cfg->>'count')::integer;
  v_show_me := coalesce((v_cfg->>'show_me')::boolean, true);
  v_first := (v_cfg->>'name_style') = 'first';
  v_pct := coalesce((v_cfg->>'show_percent')::boolean, false);

  return query
  with ranked as (
    select p.id, p.display_name as dn,
           (row_number() over (order by p.score desc, coalesce(p.total_response_time_ms, 0) asc, p.joined_at asc, p.id))::integer as rk
    from quiz_participants p
    where p.session_id = p_session_id
      and exists (select 1 from quiz_answers a where a.participant_id = p.id)
  )
  select r.rk,
         case when v_first then coalesce(nullif(split_part(btrim(r.dn), ' ', 1), ''), r.dn) else r.dn end,
         r.id = v_me,
         case when v_pct then (select round(100.0 * coalesce(sum(qq.marks) filter (where a.is_correct), 0) / nullif(sum(qq.marks), 0))::integer
                           from quiz_answers a join quiz_questions qq on qq.id = a.question_id and not qq.is_hidden
                          where a.participant_id = r.id) else null end
  from ranked r
  where r.rk <= v_n or (v_show_me and r.id = v_me)
  order by r.rk;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_quiz_rank(p_session_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.rank::int
  from quiz_session_results r
  join quiz_participants p on p.id = r.participant_id
  where r.session_id = p_session_id and p.auth_user_id = auth.uid() and not exists (select 1 from quiz_sessions hs where hs.id = p_session_id and hs.hide_trainee_result)
$function$;

create or replace function public.set_session_show_result(p_kind text, p_session_id uuid, p_show boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid := current_quiz_admin_company_id();
  v_open uuid;
begin
  if v_company is null or not coalesce(current_quiz_admin_can_edit(), false) then raise exception 'Not authorized.'; end if;
  if p_show is null then raise exception 'Choose ON or OFF.'; end if;

  if p_kind = 'quiz' then
    select open_link_id into v_open from quiz_sessions where id = p_session_id and company_id = v_company for update;
    if not found then raise exception 'This quiz run was not found.'; end if;
    if v_open is not null then raise exception 'Open test links always show the result.'; end if;
    if p_show then
      update quiz_sessions
         set hide_trainee_result = false, reveal_answers = coalesce(reveal_before_hide, reveal_answers), reveal_before_hide = null
       where id = p_session_id;
    else
      -- right / wrong while answering is a result too; what it was is kept for switching back
      update quiz_sessions
         set hide_trainee_result = true, reveal_before_hide = coalesce(reveal_before_hide, reveal_answers), reveal_answers = false
       where id = p_session_id;
    end if;
  elsif p_kind = 'exam' then
    select open_link_id into v_open from exam_sessions where id = p_session_id and company_id = v_company for update;
    if not found then raise exception 'This exam run was not found.'; end if;
    if v_open is not null then raise exception 'Open test links share their results by themselves.'; end if;
    update exam_sessions
       set release_when_finished = p_show,
           results_released = p_show and finished_at is not null,
           results_released_at = case when p_show and finished_at is not null then now() else null end
     where id = p_session_id;
  else
    raise exception 'Unknown kind.';
  end if;
end;
$$;

revoke all on function public.set_session_show_result(text, uuid, boolean) from public, anon;
grant execute on function public.set_session_show_result(text, uuid, boolean) to authenticated;
