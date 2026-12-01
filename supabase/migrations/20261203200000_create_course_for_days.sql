-- "Copy Induction days into a Course" in one step: makes a NEW course (in the same company as the days) and copies the chosen days into it
-- as Modules, one after the other, using the existing day -> module copy (so each copy remembers its original and can be updated later).
-- Needed because a company that has Induction days but no Course yet (the owner company) had nowhere to copy them to.

create or replace function public.create_course_for_days(p_name text, p_days uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company uuid; v_course uuid; v_code text; n integer := 0; d uuid; r jsonb;
  v_copied integer := 0; v_skipped jsonb := '[]'::jsonb; v_modules integer := 0;
begin
  if p_days is null or array_length(p_days, 1) is null then raise exception 'Choose at least one day.'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Give the new course a name.'; end if;

  select distinct company_id into v_company from induction_days where id = any (p_days);
  if v_company is null then raise exception 'Induction day not found.'; end if;
  if (select count(distinct company_id) from induction_days where id = any (p_days)) <> 1 then raise exception 'Choose days of one company.'; end if;
  if v_company is distinct from public.current_employee_company_id() and not public.current_company_is_platform_operator() then
    raise exception 'You can only copy your own company''s days.' using errcode = '42501';
  end if;

  -- a free course code like IND-001
  loop
    n := n + 1;
    v_code := 'IND-' || lpad(n::text, 3, '0');
    exit when not exists (select 1 from courses where company_id = v_company and course_code = v_code);
  end loop;

  insert into courses (company_id, course_code, course_name, short_description, active, display_order)
  values (v_company, v_code, btrim(p_name), 'Copied from the Induction days.', true,
          coalesce((select max(display_order) from courses where company_id = v_company), 0) + 1)
  returning id into v_course;

  -- in the order the days are shown in Induction
  for d in select x.id from induction_days x where x.id = any (p_days) order by x.display_order, x.title, x.id loop
    r := public.copy_day_to_course_module(d, v_course);
    v_modules := v_modules + 1;
    v_copied := v_copied + coalesce((r ->> 'copied')::integer, 0);
    v_skipped := v_skipped || coalesce(r -> 'skipped', '[]'::jsonb);
  end loop;

  return jsonb_build_object('course_id', v_course, 'course_code', v_code, 'modules', v_modules, 'copied', v_copied, 'skipped', v_skipped);
end $$;
revoke all on function public.create_course_for_days(text, uuid[]) from public, anon;
grant execute on function public.create_course_for_days(text, uuid[]) to authenticated;
