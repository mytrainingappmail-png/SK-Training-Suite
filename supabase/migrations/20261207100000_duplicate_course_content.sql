-- Duplicate a lesson, a chapter or a whole course (same company), from the Courses editor.
--
-- Copies everything that makes the content: the lesson's text, parts, FAQ, picture, video link, attached file(s) and its own test
-- (with every question and answer). It does NOT copy anything about people (enrolments, progress, results), and the copy is
-- not linked to anything: no Induction link, no platform "master" link, so later edits of the original never touch it.
-- A duplicated course starts as a Draft. The course's final test (a "quiz" lesson at the end) is copied with a duplicated
-- course but never with a duplicated chapter (a course has only one final test).

create or replace function public._dup_row(p_table regclass, p_src uuid, p_over jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid := gen_random_uuid(); n integer;
begin
  execute format($f$insert into %1$s select r.* from %1$s s cross join lateral jsonb_populate_record(null::%1$s, to_jsonb(s) || $1) r where s.id = $2$f$, p_table)
    using coalesce(p_over, '{}'::jsonb) || jsonb_build_object('id', v_new, 'created_at', now(), 'updated_at', now()), p_src;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Source row % not found in %', p_src, p_table; end if;
  return v_new;
end $$;

create or replace function public._dup_assessment(p_src uuid, p_company uuid, p_lesson uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid; q record; o record; v_q uuid;
begin
  v_new := _dup_row('assessments', p_src, jsonb_build_object(
    'company_id', p_company, 'lesson_id', p_lesson, 'assessment_code', 'T-' || upper(substr(md5(gen_random_uuid()::text), 1, 12))));
  for q in select id from question_bank where assessment_id = p_src order by display_order loop
    v_q := _dup_row('question_bank', q.id, jsonb_build_object('assessment_id', v_new, 'question_code', 'q-' || substr(md5(gen_random_uuid()::text), 1, 12)));
    for o in select id from question_options where question_id = q.id order by display_order loop
      perform _dup_row('question_options', o.id, jsonb_build_object('question_id', v_q));
    end loop;
  end loop;
  return v_new;
end $$;

create or replace function public._dup_lesson(p_src uuid, p_module uuid, p_company uuid, p_over jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid; r record; a record;
begin
  v_new := _dup_row('lessons', p_src, coalesce(p_over, '{}'::jsonb) || jsonb_build_object('module_id', p_module));
  for r in select id from learning_resources where lesson_id = p_src order by display_order loop
    perform _dup_row('learning_resources', r.id, jsonb_build_object('lesson_id', v_new));
  end loop;
  for a in select id from assessments where lesson_id = p_src loop
    perform _dup_assessment(a.id, p_company, v_new);
  end loop;
  return v_new;
end $$;

create or replace function public._dup_module(p_src uuid, p_course uuid, p_company uuid, p_over jsonb, p_with_final boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_new uuid; l record;
begin
  v_new := _dup_row('modules', p_src, coalesce(p_over, '{}'::jsonb) || jsonb_build_object(
    'course_id', p_course, 'module_code', 'MOD-' || upper(substr(md5(gen_random_uuid()::text), 1, 6))));
  for l in select id from lessons where module_id = p_src and (p_with_final or lesson_type <> 'quiz') order by display_order loop
    perform _dup_lesson(l.id, v_new, p_company, null);
  end loop;
  return v_new;
end $$;

-- who may copy: the company that owns the course, or the platform owner
create or replace function public._dup_check_course(p_course uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid;
begin
  select company_id into v_company from courses where id = p_course;
  if v_company is null then raise exception 'Course not found.'; end if;
  if v_company is distinct from public.current_employee_company_id() and not public.current_company_is_platform_operator() then
    raise exception 'You can only copy your own company''s courses.' using errcode = '42501';
  end if;
  return v_company;
end $$;

create or replace function public.duplicate_lesson(p_lesson uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_module uuid; v_course uuid; v_company uuid; v_order integer; v_title text; v_new uuid; v_type text;
begin
  select l.module_id, m.course_id, l.display_order, l.lesson_title, l.lesson_type into v_module, v_course, v_order, v_title, v_type
  from lessons l join modules m on m.id = l.module_id where l.id = p_lesson;
  if v_module is null then raise exception 'Lesson not found.'; end if;
  if v_type = 'quiz' then raise exception 'The final test is copied together with the course.'; end if;
  v_company := _dup_check_course(v_course);
  -- make room right after the original
  update lessons set display_order = display_order + 1 where module_id = v_module and display_order > v_order and lesson_type <> 'quiz';
  v_new := _dup_lesson(p_lesson, v_module, v_company, jsonb_build_object('lesson_title', left(v_title, 120) || ' (copy)', 'display_order', v_order + 1));
  return v_new;
end $$;

create or replace function public.duplicate_module(p_module uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_course uuid; v_company uuid; v_name text; v_order integer; v_new uuid;
begin
  select course_id, module_name into v_course, v_name from modules where id = p_module;
  if v_course is null then raise exception 'Chapter not found.'; end if;
  v_company := _dup_check_course(v_course);
  select coalesce(max(module_order), 0) + 1 into v_order from modules where course_id = v_course;
  v_new := _dup_module(p_module, v_course, v_company, jsonb_build_object('module_name', left(v_name, 120) || ' (copy)', 'module_order', v_order), false);
  return v_new;
end $$;

create or replace function public.duplicate_course(p_course uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_name text; v_base text; v_code text; v_new uuid; m record;
begin
  v_company := _dup_check_course(p_course);
  select course_name, course_code into v_name, v_base from courses where id = p_course;
  v_code := v_base || '-COPY';
  while exists (select 1 from courses where course_code = v_code) loop
    v_code := v_base || '-' || upper(substr(md5(random()::text), 1, 4));
  end loop;
  v_new := _dup_row('courses', p_course, jsonb_build_object(
    'course_name', left(v_name, 120) || ' (copy)', 'course_code', v_code, 'active', false, 'created_by', null,
    'display_order', coalesce((select max(display_order) from courses where company_id = v_company), 0) + 1));
  for m in select id from modules where course_id = p_course order by module_order loop
    perform _dup_module(m.id, v_new, v_company, null, true);
  end loop;
  return v_new;
end $$;

revoke all on function public._dup_row(regclass, uuid, jsonb), public._dup_assessment(uuid, uuid, uuid), public._dup_lesson(uuid, uuid, uuid, jsonb),
  public._dup_module(uuid, uuid, uuid, jsonb, boolean), public._dup_check_course(uuid) from public, anon, authenticated;
revoke all on function public.duplicate_lesson(uuid), public.duplicate_module(uuid), public.duplicate_course(uuid) from public, anon;
grant execute on function public.duplicate_lesson(uuid), public.duplicate_module(uuid), public.duplicate_course(uuid) to authenticated;
