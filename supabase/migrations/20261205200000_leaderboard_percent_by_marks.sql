-- The running percentage on the Live Quiz leaderboards is calculated from MARKS, like the result (it counted questions, so a quiz with
-- 2-mark questions showed e.g. 87% on the leaderboard and 88% in the result). While a quiz runs: marks earned / marks of the questions
-- answered so far. When it has ended the host screen shows exactly the result percentage.

-- the host's leaderboard also gets the marks (earned / of the questions answered); extra columns only
drop function if exists public.get_quiz_live_admin(uuid);
create function public.get_quiz_live_admin(p_session_id uuid)
returns table(participant_id uuid, answered_count integer, correct_count integer, wrong_count integer, stopped_at timestamp with time zone, stop_reason text, marks_got integer, marks_answered integer)
language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not exists (select 1 from quiz_sessions s where s.id = p_session_id and s.company_id = current_quiz_admin_company_id()) then
    raise exception 'Session not found or not authorized.';
  end if;
  return query
  select qp.id,
    count(a.id)::int,
    (count(a.id) filter (where a.is_correct))::int,
    (count(a.id) filter (where not coalesce(a.is_correct, false)))::int,
    qp.stopped_at,
    qp.stop_reason,
    coalesce(sum(qq.marks) filter (where a.is_correct), 0)::int,
    coalesce(sum(qq.marks), 0)::int
  from quiz_participants qp
  left join quiz_answers a on a.participant_id = qp.id and a.session_id = p_session_id
  left join quiz_questions qq on qq.id = a.question_id and not qq.is_hidden
  where qp.session_id = p_session_id
  group by qp.id, qp.stopped_at, qp.stop_reason, qp.joined_at
  order by qp.joined_at;
end;
$$;
revoke all on function public.get_quiz_live_admin(uuid) from public, anon;
grant execute on function public.get_quiz_live_admin(uuid) to authenticated;

-- the trainee's own top-ranks board (only shows a percentage when the company switched it on)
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
