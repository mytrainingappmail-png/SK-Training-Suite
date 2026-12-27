-- Certificate minimum score: a quiz / exam can ask for more than its pass mark before a certificate is given
-- (passing 85%, certificate from 90%). Empty = the pass mark, exactly as before. A number below the pass mark has no effect.
-- The three certificate functions below are the live definitions with only that threshold changed.

alter table public.quizzes add column if not exists cert_min_pct integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'quizzes_cert_min_pct_check') then
    alter table public.quizzes add constraint quizzes_cert_min_pct_check check (cert_min_pct is null or cert_min_pct between 1 and 100);
  end if;
end $$;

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

CREATE OR REPLACE FUNCTION public.issue_certificate_for_participant(p_participant_id uuid)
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
  v_company_id uuid;
  v_session_id uuid;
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
  select qs.company_id, qp.session_id, qz.title, qp.display_name, coalesce(qp.marks_earned, qp.correct_count), greatest(qz.passing_score_pct, coalesce(qz.cert_min_pct, qz.passing_score_pct)), qz.issue_certificate
    into v_company_id, v_session_id, v_quiz_title, v_display_name, v_correct, v_pass_pct, v_issue_certificate
  from quiz_participants qp
  join quiz_sessions qs on qs.id = qp.session_id
  join quizzes qz on qz.id = qs.quiz_id
  where qp.id = p_participant_id;

  if v_company_id is null then
    raise exception 'Participant not found.';
  end if;
  if v_company_id <> current_quiz_admin_company_id() then
    raise exception 'Not authorized for this participant.';
  end if;

  if not coalesce(v_issue_certificate, true) then
    raise exception 'This quiz does not issue certificates.';
  end if;

  select (case when exists (select 1 from quiz_participants qp3 where qp3.id = p_participant_id and qp3.marks_earned is null) then count(*) else coalesce(sum(marks), 0) end)::int into v_total from quiz_questions where quiz_id = (select qs2.quiz_id from quiz_sessions qs2 where qs2.id = v_session_id) and not is_hidden and quiz_in_set((select qp4.question_ids from quiz_participants qp4 where qp4.id = p_participant_id), quiz_questions.id);
  v_pct := case when v_total = 0 then 0 else round(100.0 * v_correct / v_total) end;

  if v_pct < v_pass_pct then
    raise exception 'Certificates are given from % percent and above.', v_pass_pct;
  end if;

  select c.company_name into v_company_display_name from companies c where c.id = v_company_id;
  v_eligibility := public.quiz_effective_cert_eligibility((select qs9.quiz_id from quiz_sessions qs9 where qs9.id = v_session_id), v_company_id);
  select * into v_cert from quiz_cert_templates where company_id = v_company_id and is_active = true;

  select r.rnk into v_rank from (
    select qp2.id, rank() over (order by coalesce(qp2.marks_earned, qp2.correct_count)::numeric / nullif(quiz_participant_total(qp2.id), 0) desc nulls last, qp2.total_response_time_ms asc) as rnk
    from quiz_participants qp2 where qp2.session_id = v_session_id
  ) r where r.id = p_participant_id;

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
  if coalesce(v_rt_on, false) and v_rank between 1 and 3 and v_rt is not null and jsonb_typeof(v_rt) = 'object' and not exists (select 1 from quiz_sessions os where os.id = v_session_id and os.open_link_id is not null) then
    v_rank_no := v_rank;
    v_ttl := nullif(btrim(v_rt->>'cert_title'), '');
    v_line := nullif(btrim(v_rt->>'cert_line'), '');
    v_tail := coalesce(nullif(btrim(v_rt->>'cert_score'), ''), 'PASS');
  end if;

  select qc.id into v_row_id from quiz_certificates qc where qc.participant_id = p_participant_id;
  if v_row_id is null then
    insert into quiz_certificates (company_id, session_id, participant_id, cert_number, candidate_name, quiz_title, score_line, template, rank_no, title_override, achievement_override)
    values (
      v_company_id, v_session_id, p_participant_id,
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

CREATE OR REPLACE FUNCTION public.issue_exam_certificate(p_participant_id uuid)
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
  v_company_id uuid;
  v_session_id uuid;
  v_finished timestamptz;
  v_quiz_title text;
  v_display_name text;
  v_pass_pct int;
  v_issue boolean;
  v_quiz_id uuid;
  v_total numeric;
  v_got numeric;
  v_pct int;
  v_row_id uuid;
  v_cert record;
  v_eligibility text;
  v_company_display_name text;
  v_rank int;
  v_pending int;
begin
  if exists (select 1 from exam_participants pp join exam_sessions ps on ps.id = pp.session_id where pp.id = p_participant_id and ps.is_practice) then
    raise exception 'A practice run does not issue certificates.';
  end if;
  select es.company_id, es.id, es.finished_at, qz.title, ep.display_name, greatest(qz.passing_score_pct, coalesce(qz.cert_min_pct, qz.passing_score_pct)), qz.issue_certificate, qz.id
    into v_company_id, v_session_id, v_finished, v_quiz_title, v_display_name, v_pass_pct, v_issue, v_quiz_id
  from exam_participants ep
  join exam_sessions es on es.id = ep.session_id
  join quizzes qz on qz.id = es.quiz_id
  where ep.id = p_participant_id;

  if v_company_id is null then raise exception 'Participant not found.'; end if;
  if v_company_id <> current_quiz_admin_company_id() then raise exception 'Not authorized for this participant.'; end if;
  if v_finished is null then raise exception 'Certificates can be issued only after the exam has finished.'; end if;
  if not coalesce(v_issue, true) then raise exception 'This exam does not issue certificates.'; end if;

  select count(*)::int into v_pending
  from exam_answers a join quiz_questions q on q.id = a.question_id
  where a.participant_id = p_participant_id and q.type = 'written' and a.marks_awarded is null
    and (coalesce(trim(a.text_answer), '') <> '' or cardinality(a.image_paths) > 0);
  if v_pending > 0 then raise exception 'Mark the written answers first, then issue the certificate.'; end if;

  v_total := exam_participant_total(p_participant_id);
  select coalesce(sum(a.marks_awarded), 0) into v_got from exam_answers a join quiz_questions hq on hq.id = a.question_id and not hq.is_hidden where a.participant_id = p_participant_id;
  v_pct := case when v_total = 0 then 0 else round(100.0 * v_got / v_total) end;
  if v_pct < v_pass_pct then raise exception 'Certificates are given from % percent and above.', v_pass_pct; end if;

  select c.company_name into v_company_display_name from companies c where c.id = v_company_id;
  v_eligibility := public.quiz_effective_cert_eligibility(v_quiz_id, v_company_id);
  select * into v_cert from quiz_cert_templates t where t.company_id = v_company_id and t.is_active = true;

  select r.rnk into v_rank from (
    select ep2.id as pid, rank() over (order by coalesce((select sum(a.marks_awarded) from exam_answers a join quiz_questions hq on hq.id = a.question_id and not hq.is_hidden where a.participant_id = ep2.id), 0) / nullif(exam_participant_total(ep2.id), 0) desc nulls last) as rnk
    from exam_participants ep2 where ep2.session_id = v_session_id
  ) r where r.pid = p_participant_id;

  if coalesce(v_eligibility, 'all_pass') = 'top1' and v_rank > 1 then
    raise exception 'Certificates go to the top-ranked participant only.';
  elsif coalesce(v_eligibility, 'all_pass') = 'top2' and v_rank > 2 then
    raise exception 'Certificates go to the top 2 ranked participants for this quiz.';
  elsif coalesce(v_eligibility, 'all_pass') = 'top3' and v_rank > 3 then
    raise exception 'Certificates go to the top 3 ranked participants only.';
  end if;

  v_rt_on := null; v_rt := null;
  select s.rank_titles_enabled, s.rank_titles into v_rt_on, v_rts from quiz_settings s where s.company_id = v_company_id;
  if not found then v_rt_on := true; v_rts := public.default_rank_titles(); end if;
  v_rt := v_rts -> (v_rank - 1);
  if coalesce(v_rt_on, false) and v_rank between 1 and 3 and v_rt is not null and jsonb_typeof(v_rt) = 'object' and not exists (select 1 from exam_sessions os where os.id = v_session_id and os.open_link_id is not null) then
    v_rank_no := v_rank;
    v_ttl := nullif(btrim(v_rt->>'cert_title'), '');
    v_line := nullif(btrim(v_rt->>'cert_line'), '');
    v_tail := coalesce(nullif(btrim(v_rt->>'cert_score'), ''), 'PASS');
  end if;

  select ec.id into v_row_id from exam_certificates ec where ec.participant_id = p_participant_id;
  if v_row_id is null then
    insert into exam_certificates (company_id, session_id, participant_id, cert_number, candidate_name, quiz_title, score_line, template, rank_no, title_override, achievement_override)
    values (
      v_company_id, v_session_id, p_participant_id,
      'CERT-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
      v_display_name, v_quiz_title, v_pct || '% — ' || v_tail,
      coalesce(v_cert.template, 'dark_elegant'), v_rank_no, v_ttl, v_line
    )
    returning exam_certificates.id into v_row_id;
  end if;

  return query
  select
    ec.id, ec.cert_number, ec.candidate_name, ec.quiz_title, ec.score_line, ec.template, ec.issued_at,
    coalesce(v_cert.company_name, v_company_display_name, ''), coalesce(v_cert.company_name_align, 'center'),
    v_cert.logo_url, coalesce(v_cert.logo_position, 'top_center'), coalesce(v_cert.logo_scale, 100),
    coalesce(v_cert.watermark_type, 'none'), v_cert.watermark_text, v_cert.watermark_image_url,
    coalesce(ec.title_override, v_cert.title, 'Certificate of Achievement'),
    coalesce(ec.achievement_override, v_cert.achievement_line, 'has successfully completed'),
    v_cert.signatory1_name, v_cert.signatory1_title, v_cert.signatory1_image_url,
    coalesce(v_cert.signatory1_scale, 100), coalesce(v_cert.signatory1_name_scale, 100),
    v_cert.signatory2_name, v_cert.signatory2_title, v_cert.signatory2_image_url,
    coalesce(v_cert.signatory2_scale, 100), coalesce(v_cert.signatory2_name_scale, 100),
    coalesce(v_cert.signature_mode, 'both'), coalesce(v_cert.signature_align, 'center'),
    coalesce(v_cert.photo_enabled, false), coalesce(v_cert.photo_frame, 'circle'), coalesce(v_cert.award_seal, 'none'), ec.candidate_photo_url
  from exam_certificates ec where ec.id = v_row_id;
end;
$function$;

-- A trainee's own place, by the same rule as the results (by percentage, so "N random questions each" ranks fairly).
-- The trainee's device cannot work this out itself: it does not know the marks of other people's questions.
create or replace function public.get_my_quiz_rank(p_session_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select r.rank::int
  from quiz_session_results r
  join quiz_participants p on p.id = r.participant_id
  where r.session_id = p_session_id and p.auth_user_id = auth.uid()
$$;
revoke all on function public.get_my_quiz_rank(uuid) from public, anon;
grant execute on function public.get_my_quiz_rank(uuid) to authenticated;
