-- "Save result: ON/OFF" on the running quiz / exam screen (owner request 2026-12-28).
-- is_practice keeps its meaning (= nothing is saved) and can now be switched while a run is going.
-- How the run PLAYS (question/option shuffle) is fixed by how it was started (launched_practice),
-- so switching in the middle never re-shuffles anyone's paper.

alter table public.quiz_sessions add column if not exists launched_practice boolean not null default false;
alter table public.exam_sessions add column if not exists launched_practice boolean not null default false;
update public.quiz_sessions set launched_practice = true where is_practice and not launched_practice;
update public.exam_sessions set launched_practice = true where is_practice and not launched_practice;

create or replace function public.set_launched_practice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.launched_practice := coalesce(new.is_practice, false);
  return new;
end;
$$;

drop trigger if exists trg_quiz_session_launched_practice on public.quiz_sessions;
create trigger trg_quiz_session_launched_practice before insert on public.quiz_sessions
  for each row execute function public.set_launched_practice();
drop trigger if exists trg_exam_session_launched_practice on public.exam_sessions;
create trigger trg_exam_session_launched_practice before insert on public.exam_sessions
  for each row execute function public.set_launched_practice();

CREATE OR REPLACE FUNCTION public.get_current_quiz_question(p_session_id uuid)
 RETURNS TABLE(question_id uuid, question_text text, type text, timer_seconds integer, question_index integer, total_questions integer, option_id uuid, option_text text, option_order integer, image_url text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_set uuid[];
  v_participant_id uuid;
  v_quiz_id uuid;
  v_company_id uuid;
  v_idx int;
  v_qid uuid;
  v_order uuid[];
  v_shuffle_options boolean;
  v_shuffle_per_participant boolean;
begin
  select id into v_participant_id
  from quiz_participants where session_id = p_session_id and auth_user_id = auth.uid();
  if v_participant_id is null then
    raise exception 'Not a participant in this session.';
  end if;

  select quiz_id, company_id, current_question_index, question_order
    into v_quiz_id, v_company_id, v_idx, v_order
  from quiz_sessions where id = p_session_id and phase = 'question';
  if v_quiz_id is null then
    return;
  end if;
  select e.idx into v_idx from quiz_effective_position(p_session_id, v_participant_id) e;
  select qp.question_ids into v_set from quiz_participants qp where qp.id = v_participant_id;

  if not quiz_module_enabled_for_company(v_company_id) then
    raise exception 'Live Quiz is not enabled for this company.';
  end if;

  select shuffle_options and not coalesce((select ps.launched_practice from quiz_sessions ps where ps.id = p_session_id), false), coalesce(shuffle_questions_per_participant, false) and not coalesce((select ps.launched_practice from quiz_sessions ps where ps.id = p_session_id), false)
    into v_shuffle_options, v_shuffle_per_participant
  from quizzes where id = v_quiz_id;

  if v_shuffle_per_participant then
    -- Same technique already used for per-participant option shuffling —
    -- a stable hash of (question id, participant id) as the sort key gives
    -- each participant their own consistent-across-refreshes but
    -- different-from-everyone-else ordering of the same question set.
    select qq.id into v_qid from quiz_questions qq
    where qq.quiz_id = v_quiz_id and not qq.is_hidden and (v_set is null or qq.id = any(v_set))
    order by md5(qq.id::text || v_participant_id::text)
    offset v_idx limit 1;
  elsif v_order is not null and v_idx < array_length(v_order, 1) then
    v_qid := v_order[v_idx + 1]; -- postgres arrays are 1-indexed
  else
    -- Defensive fallback only — the client always builds question_order
    -- pre-filtered to visible questions at launch, so this path is not
    -- expected to run in practice, but stays consistent if it ever does.
    select qq.id into v_qid from quiz_questions qq
    where qq.quiz_id = v_quiz_id and not qq.is_hidden order by qq.display_order limit 1 offset v_idx;
  end if;

  if v_qid is null then
    return;
  end if;

  return query
  select
    qq.id, qq.question_text, qq.type, coalesce((select q2.timer_seconds from quiz_questions q2 where q2.id = v_order[v_idx + 1]), qq.timer_seconds, qz.default_timer_seconds),
    v_idx, coalesce(array_length(v_order, 1), (select count(*) from quiz_questions where quiz_id = v_quiz_id and not is_hidden)::int),
    qo.id, qo.option_text,
    (case when v_shuffle_options
      then row_number() over (order by md5(qo.id::text || v_participant_id::text))
      else row_number() over (order by qo.display_order)
    end)::int as option_order,
    qq.image_url
  from quiz_questions qq
  join quizzes qz on qz.id = qq.quiz_id
  left join quiz_question_options qo on qo.question_id = qq.id
  where qq.id = v_qid
  order by option_order;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_exam_paper(p_session_id uuid)
 RETURNS TABLE(question_position integer, question_id uuid, question_text text, type text, marks integer, image_url text, option_id uuid, option_text text, option_order integer, saved_selected_option_id uuid, saved_click_x numeric, saved_click_y numeric, saved_text text, saved_image_paths text[], saved_flagged boolean, saved_hotspot_taps jsonb, hotspot_zone_count integer, saved_is_correct boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_set uuid[];
  v_pid uuid;
  v_sub timestamptz;
  v_s exam_sessions;
  v_shuffle_q boolean;
  v_shuffle_o boolean;
begin
  select ep.id, ep.submitted_at, ep.question_ids into v_pid, v_sub, v_set
  from exam_participants ep where ep.session_id = p_session_id and ep.auth_user_id = auth.uid();
  if v_pid is null then raise exception 'You have not joined this exam.'; end if;
  select * into v_s from exam_sessions es where es.id = p_session_id;
  if now() < v_s.opens_at then raise exception 'The exam has not started yet.'; end if;
  if v_sub is not null then raise exception 'You have already submitted this exam.'; end if;
  if v_s.finished_at is not null or now() > v_s.deadline_at + interval '90 seconds' then raise exception 'This exam''s time is over.'; end if;

  select coalesce(qz.shuffle_questions_per_participant, false) and not v_s.launched_practice, coalesce(qz.shuffle_options, false) and not v_s.launched_practice
    into v_shuffle_q, v_shuffle_o from quizzes qz where qz.id = v_s.quiz_id;

  return query
  with qs as (
    select q.*, row_number() over (
      order by case when v_shuffle_q then md5(q.id::text || v_pid::text) else lpad(q.display_order::text, 10, '0') end
    )::int as pos
    from quiz_questions q where q.quiz_id = v_s.quiz_id and not q.is_hidden and (v_set is null or q.id = any(v_set))
  )
  select qs.pos, qs.id, qs.question_text, qs.type, qs.marks, qs.image_url,
    o.id, o.option_text,
    case when o.id is null then null
         when v_shuffle_o and qs.type <> 'truefalse' then (row_number() over (partition by qs.id order by md5(o.id::text || v_pid::text)))::int
         else (row_number() over (partition by qs.id order by o.display_order))::int end,
    a.selected_option_id, a.click_x, a.click_y, a.text_answer, coalesce(a.image_paths, '{}'::text[]), coalesce(a.flagged, false),
    coalesce(a.hotspot_taps, '[]'::jsonb),
    case when qs.hotspot_zones is not null and jsonb_typeof(qs.hotspot_zones) = 'array' then jsonb_array_length(qs.hotspot_zones) else null end,
    case when v_s.reveal_answers then a.is_correct end
  from qs
  left join quiz_question_options o on o.question_id = qs.id
  left join exam_answers a on a.question_id = qs.id and a.participant_id = v_pid
  order by qs.pos, 9;
end;
$function$;

CREATE OR REPLACE FUNCTION public.join_quiz_session(p_session_id uuid, p_display_name text)
 RETURNS TABLE(participant_id uuid, score integer, correct_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_join_mode text;
  v_company_id uuid;
  v_roster_ok boolean;
  v_existing uuid;
  v_pick integer;
begin
  if auth.uid() is null then
    raise exception 'Must be signed in to join a quiz.';
  end if;

  select join_mode, company_id, pick_count into v_join_mode, v_company_id, v_pick
  from quiz_sessions where id = p_session_id and phase <> 'ended';

  if v_company_id is null then
    raise exception 'This quiz session is no longer available.';
  end if;

  if not quiz_module_enabled_for_company(v_company_id) then
    raise exception 'Live Quiz is not enabled for this company.';
  end if;

  if v_join_mode = 'strict' then
    select exists(
      select 1 from quiz_roster
      where company_id = v_company_id and active = true
        and (lower(name) = lower(trim(p_display_name)) or lower(employee_code) = lower(trim(p_display_name)))
    ) into v_roster_ok;
    if not v_roster_ok then
      raise exception 'You are not on the registered trainee list for this quiz.';
    end if;
  end if;

  select id into v_existing from quiz_participants
  where session_id = p_session_id and auth_user_id = auth.uid();

  if v_existing is null then
    insert into quiz_participants (session_id, auth_user_id, display_name)
    values (p_session_id, auth.uid(), trim(p_display_name))
    returning id into v_existing;
    -- "N random questions per trainee": draw this trainee's own set now (only while the anti-cheat per-trainee shuffle is on)
    if v_pick is not null and exists (
         select 1 from quizzes qz join quiz_sessions s on s.quiz_id = qz.id
          where s.id = p_session_id and coalesce(qz.shuffle_questions_per_participant, false) and not coalesce(s.launched_practice, false)) then
      update quiz_participants
         set question_ids = quiz_pick_ids((select s2.quiz_id from quiz_sessions s2 where s2.id = p_session_id), v_pick)
       where id = v_existing;
    end if;
  end if;

  return query select qp.id, qp.score, qp.correct_count from quiz_participants qp where qp.id = v_existing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.quiz_current_question_id(p_session_id uuid, p_participant_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_set uuid[];
  v_quiz uuid;
  v_idx int;
  v_order uuid[];
  v_shuffle boolean;
  v_qid uuid;
begin
  select quiz_id, current_question_index, question_order into v_quiz, v_idx, v_order
  from quiz_sessions where id = p_session_id and phase = 'question';
  if v_quiz is null then return null; end if;
  select e.idx into v_idx from quiz_effective_position(p_session_id, p_participant_id) e;

  select coalesce(shuffle_questions_per_participant, false) and not coalesce((select ps.launched_practice from quiz_sessions ps where ps.id = p_session_id), false) into v_shuffle from quizzes where id = v_quiz;

  select qp.question_ids into v_set from quiz_participants qp where qp.id = p_participant_id;

  if v_shuffle then
    select qq.id into v_qid from quiz_questions qq
    where qq.quiz_id = v_quiz and not qq.is_hidden and (v_set is null or qq.id = any(v_set))
    order by md5(qq.id::text || p_participant_id::text)
    offset v_idx limit 1;
  elsif v_order is not null and v_idx < array_length(v_order, 1) then
    v_qid := v_order[v_idx + 1];
  else
    select qq.id into v_qid from quiz_questions qq
    where qq.quiz_id = v_quiz and not qq.is_hidden order by qq.display_order limit 1 offset v_idx;
  end if;
  return v_qid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.quiz_is_in_use(p_quiz_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from quiz_sessions s where s.quiz_id = p_quiz_id and s.ended_at is null and not coalesce(s.launched_practice, false))
      or exists (select 1 from exam_sessions e where e.quiz_id = p_quiz_id and e.finished_at is null);
$function$;

create or replace function public.set_session_save_result(p_kind text, p_session_id uuid, p_save boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid := current_quiz_admin_company_id();
  v_open uuid;
  v_deadline timestamptz;
begin
  if v_company is null or not coalesce(current_quiz_admin_can_edit(), false) then raise exception 'Not authorized.'; end if;
  if p_save is null then raise exception 'Choose ON or OFF.'; end if;

  if p_kind = 'quiz' then
    select open_link_id into v_open from quiz_sessions where id = p_session_id and company_id = v_company for update;
    if not found then raise exception 'This quiz run was not found.'; end if;
    if v_open is not null then raise exception 'Results of an open test link are always saved.'; end if;
    if not p_save and exists (select 1 from quiz_certificates c where c.session_id = p_session_id) then
      raise exception 'Certificates have already been given in this quiz, so its result stays saved.';
    end if;
    update quiz_sessions
       set is_practice = not p_save,
           practice_purge_at = case when p_save then null else now() + interval '24 hours' end
     where id = p_session_id;
  elsif p_kind = 'exam' then
    select open_link_id, deadline_at into v_open, v_deadline from exam_sessions where id = p_session_id and company_id = v_company for update;
    if not found then raise exception 'This exam run was not found.'; end if;
    if v_open is not null then raise exception 'Results of an open test link are always saved.'; end if;
    if not p_save and exists (select 1 from exam_certificates c where c.session_id = p_session_id) then
      raise exception 'Certificates have already been given in this exam, so its result stays saved.';
    end if;
    update exam_sessions
       set is_practice = not p_save,
           practice_purge_at = case when p_save then null else greatest(now(), coalesce(v_deadline, now())) + interval '24 hours' end
     where id = p_session_id;
  else
    raise exception 'Unknown kind.';
  end if;
end;
$$;

revoke all on function public.set_session_save_result(text, uuid, boolean) from public, anon;
grant execute on function public.set_session_save_result(text, uuid, boolean) to authenticated;
