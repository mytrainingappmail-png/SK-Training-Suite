-- Induction Day <-> Course Module copy: now carries EVERYTHING of a page, not only its main text.
--   * the page's own TEST (a test attached to the card  <->  a test attached to the lesson) with its questions and options
--   * the page's FAQ
--   * the page's PARTS (Part 1, 2, 3 ...) and the "pass the test to continue" switch
--   * a stand-alone FAQ card (becomes a lesson that holds the FAQ)
-- Test cards <-> quiz lessons were already copied. Cards that have no place in a course (Projects, Acknowledge, Feedback, Task, Contact)
-- are still listed as "not copied". Updating a pair ("Update the other one too") carries all of this as well, adding and changing only.
-- Replaces the five functions of 20261119100000_induction_course_copies.sql (same names and arguments, so the screens need no change).

create or replace function public._dmc_fp_day(p_day uuid) returns text
language sql stable security definer set search_path = public as $$
  select md5(
    coalesce((select coalesce(d.title, '') || '|' || coalesce(d.description, '') || '|' || coalesce(d.thumbnail_url, '') from induction_days d where d.id = p_day), '') ||
    coalesce((select string_agg(s.section_type || '|' || s.title || '|' || coalesce(s.page_content, '') || '|' || coalesce(s.thumbnail_url, '') || '|' ||
                                coalesce(s.faq_items::text, '') || '|' || coalesce((s.config -> 'parts')::text, '') || '|' || coalesce(s.config ->> 'test_required', '') || '|' ||
                                coalesce(case when s.assessment_id is not null then public._pcl_fp_assessment(s.assessment_id) end, ''),
                                E'\n' order by s.display_order, s.title, s.id)
                from induction_day_sections s where s.day_id = p_day and s.section_type in ('page', 'test', 'faq')), ''));
$$;

create or replace function public._dmc_fp_module(p_module uuid) returns text
language sql stable security definer set search_path = public as $$
  select md5(
    coalesce((select coalesce(m.module_name, '') || '|' || coalesce(m.description, '') || '|' || coalesce(m.thumbnail, '') from modules m where m.id = p_module), '') ||
    coalesce((select string_agg(l.lesson_type || '|' || l.lesson_title || '|' || coalesce(l.content, '') || '|' || coalesce(l.thumbnail, '') || '|' ||
                                coalesce(l.faq_items::text, '') || '|' || coalesce(l.parts::text, '') || '|' || coalesce(l.test_required::text, '') || '|' ||
                                coalesce((select public._pcl_fp_assessment(a.id) from assessments a where a.lesson_id = l.id limit 1), ''),
                                E'\n' order by l.display_order, l.lesson_title, l.id)
                from lessons l where l.module_id = p_module and l.lesson_type in ('text', 'quiz') and coalesce(l.active, true)), ''));
$$;

-- ── Day -> new Module ──
create or replace function public.copy_day_to_course_module(p_day uuid, p_course uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d induction_days%rowtype; v_course_company uuid; v_mod uuid; v_link uuid; s record; v_les uuid;
  v_copied integer := 0; v_skipped jsonb := '[]'::jsonb; v_order integer := 0; v_temp uuid[] := '{}'::uuid[];
begin
  select * into d from induction_days where id = p_day;
  if not found then raise exception 'Induction day not found.'; end if;
  if d.company_id is distinct from public.current_employee_company_id() and not public.current_company_is_platform_operator() then
    raise exception 'You can only copy your own company''s days.' using errcode = '42501';
  end if;
  select company_id into v_course_company from courses where id = p_course;
  if v_course_company is null then raise exception 'Course not found.'; end if;
  if v_course_company is distinct from d.company_id then raise exception 'Choose a course of the same company.'; end if;

  insert into modules (course_id, module_name, description, module_order, active, thumbnail)
  values (p_course, d.title, d.description, coalesce((select max(m.module_order) from modules m where m.course_id = p_course), 0) + 1, d.active, d.thumbnail_url)
  returning id into v_mod;
  insert into day_module_links (company_id, day_id, module_id) values (d.company_id, p_day, v_mod) returning id into v_link;

  for s in select * from induction_day_sections where day_id = p_day order by display_order, title, id loop
    if s.section_type = 'page' then
      v_order := v_order + 1;
      insert into lessons (module_id, lesson_title, lesson_type, content, display_order, thumbnail, active, downloadable, faq_items, parts, test_required)
      values (v_mod, s.title, 'text', s.page_content, v_order, coalesce(s.thumbnail_url, ''), true, false,
              coalesce(s.faq_items, '[]'::jsonb), coalesce(s.config -> 'parts', '[]'::jsonb), coalesce((s.config ->> 'test_required')::boolean, true))
      returning id into v_les;
      insert into day_module_map (link_id, kind, a_id, b_id) values (v_link, 'item', s.id, v_les);
      if s.assessment_id is not null then perform _pcm_clone_assessment(s.assessment_id, d.company_id, v_les); end if;   -- the page's own test
      v_copied := v_copied + 1;
    elsif s.section_type = 'test' then
      v_order := v_order + 1;
      insert into lessons (module_id, lesson_title, lesson_type, content, display_order, thumbnail, active, downloadable)
      values (v_mod, s.title, 'quiz', null, v_order, coalesce(s.thumbnail_url, ''), true, false) returning id into v_les;
      insert into day_module_map (link_id, kind, a_id, b_id) values (v_link, 'item', s.id, v_les);
      if s.assessment_id is not null then
        perform _pcm_clone_assessment(s.assessment_id, d.company_id, v_les);
      end if;
      v_copied := v_copied + 1;
    elsif s.section_type = 'faq' then
      v_order := v_order + 1;
      insert into lessons (module_id, lesson_title, lesson_type, content, display_order, thumbnail, active, downloadable, faq_items)
      values (v_mod, s.title, 'text', '', v_order, coalesce(s.thumbnail_url, ''), true, false, coalesce(s.faq_items, '[]'::jsonb)) returning id into v_les;
      insert into day_module_map (link_id, kind, a_id, b_id) values (v_link, 'item', s.id, v_les);
      v_copied := v_copied + 1;
    else
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('title', s.title, 'type', s.section_type));
    end if;
  end loop;

  perform _dmc_capture_new(v_link, true, v_temp);
  update day_module_links set fp_day = _dmc_fp_day(p_day), fp_module = _dmc_fp_module(v_mod), last_synced_at = now() where id = v_link;
  return jsonb_build_object('module_id', v_mod, 'copied', v_copied, 'skipped', v_skipped);
end $$;

-- ── Module -> new Day ──
create or replace function public.copy_module_to_induction_day(p_module uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m modules%rowtype; v_company uuid; v_day uuid; v_link uuid; l record; v_card uuid; v_ass uuid;
  v_copied integer := 0; v_skipped jsonb := '[]'::jsonb; v_order integer := 0; v_temp uuid[] := '{}'::uuid[];
begin
  select * into m from modules where id = p_module;
  if not found then raise exception 'Module not found.'; end if;
  select company_id into v_company from courses where id = m.course_id;
  if v_company is distinct from public.current_employee_company_id() and not public.current_company_is_platform_operator() then
    raise exception 'You can only copy your own company''s modules.' using errcode = '42501';
  end if;

  insert into induction_days (company_id, title, description, display_order, active, thumbnail_url)
  values (v_company, m.module_name, m.description, coalesce((select max(x.display_order) from induction_days x where x.company_id = v_company), 0) + 1,
          coalesce(m.active, true), nullif(m.thumbnail, ''))
  returning id into v_day;
  insert into day_module_links (company_id, day_id, module_id) values (v_company, v_day, p_module) returning id into v_link;

  for l in select * from lessons where module_id = p_module order by display_order, lesson_title, id loop
    if not coalesce(l.active, true) then continue; end if;
    if l.lesson_type = 'text' then
      v_order := v_order + 1;
      insert into induction_day_sections (company_id, day_id, section_type, title, display_order, page_content, thumbnail_url, faq_items, config)
      values (v_company, v_day, 'page', l.lesson_title, v_order, l.content, nullif(l.thumbnail, ''),
              coalesce(l.faq_items, '[]'::jsonb), jsonb_build_object('parts', coalesce(l.parts, '[]'::jsonb), 'test_required', coalesce(l.test_required, true)))
      returning id into v_card;
      insert into day_module_map (link_id, kind, a_id, b_id) values (v_link, 'item', v_card, l.id);
      select a.id into v_ass from assessments a where a.lesson_id = l.id order by a.created_at limit 1;   -- the lesson's own test
      if v_ass is not null then
        update induction_day_sections set assessment_id = _pcm_clone_assessment(v_ass, v_company, null) where id = v_card;
      end if;
      v_copied := v_copied + 1;
    elsif l.lesson_type = 'quiz' then
      v_order := v_order + 1;
      insert into induction_day_sections (company_id, day_id, section_type, title, display_order, thumbnail_url)
      values (v_company, v_day, 'test', l.lesson_title, v_order, nullif(l.thumbnail, '')) returning id into v_card;
      insert into day_module_map (link_id, kind, a_id, b_id) values (v_link, 'item', v_card, l.id);
      select a.id into v_ass from assessments a where a.lesson_id = l.id order by a.created_at limit 1;
      if v_ass is not null then
        update induction_day_sections set assessment_id = _pcm_clone_assessment(v_ass, v_company, null) where id = v_card;
      end if;
      v_copied := v_copied + 1;
    else
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('title', l.lesson_title, 'type', l.lesson_type));
    end if;
  end loop;

  perform _dmc_capture_new(v_link, false, v_temp);
  update day_module_links set fp_day = _dmc_fp_day(v_day), fp_module = _dmc_fp_module(p_module), last_synced_at = now() where id = v_link;
  return jsonb_build_object('day_id', v_day, 'copied', v_copied, 'skipped', v_skipped);
end $$;

-- ── "Update the other one too" ──
create or replace function public.sync_day_module_copy(p_from_kind text, p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_link day_module_links%rowtype; v_company uuid; v_a boolean; v_temp uuid[];
  s record; l record; v_pair uuid; v_dst_ass uuid; v_src_ass uuid; v_new uuid; v_added integer := 0; v_updated integer := 0;
  v_next integer; v_pair_type text;
begin
  if p_from_kind not in ('day', 'module') then raise exception 'Unknown kind.'; end if;
  v_a := (p_from_kind = 'day');
  if v_a then
    select d.company_id into v_company from induction_days d where d.id = p_from;
    select * into v_link from day_module_links k where k.day_id = p_from and k.module_id = p_to;
  else
    select c.company_id into v_company from modules m join courses c on c.id = m.course_id where m.id = p_from;
    select * into v_link from day_module_links k where k.module_id = p_from and k.day_id = p_to;
  end if;
  if v_company is null then raise exception 'Not found.'; end if;
  if v_company is distinct from public.current_employee_company_id() and not public.current_company_is_platform_operator() then
    raise exception 'You can only update your own company''s content.' using errcode = '42501';
  end if;
  if v_link.id is null then raise exception 'These two are not linked as copies.'; end if;

  -- lend the known test pairs to the shared in-place test sync
  select coalesce(array_agg(case when v_a then m.b_id else m.a_id end), '{}'::uuid[]) into v_temp
    from day_module_map m where m.link_id = v_link.id and m.kind <> 'item';
  begin
    insert into platform_content_map (kind, source_id, target_id, target_company_id, parent_target_id)
    select m.kind, case when v_a then m.a_id else m.b_id end, case when v_a then m.b_id else m.a_id end, v_company, case when v_a then m.parent_b else m.parent_a end
      from day_module_map m where m.link_id = v_link.id and m.kind <> 'item';
  exception when unique_violation then
    raise exception 'This content was received through the platform update and cannot be kept in step with a copy.';
  end;

  if v_a then
    -- Day -> Module : name, description, picture (where the module lives is never touched)
    update modules set module_name = d.title, description = d.description, thumbnail = d.thumbnail_url, updated_at = now()
      from induction_days d where d.id = p_from and modules.id = p_to;
    for s in select * from induction_day_sections where day_id = p_from and section_type in ('page', 'test', 'faq') order by display_order, title, id loop
      select m.b_id into v_pair from day_module_map m where m.link_id = v_link.id and m.kind = 'item' and m.a_id = s.id;
      if v_pair is null then
        select coalesce(max(display_order), 0) + 1 into v_next from lessons where module_id = p_to;
        insert into lessons (module_id, lesson_title, lesson_type, content, display_order, thumbnail, active, downloadable, faq_items, parts, test_required)
        values (p_to, s.title, case when s.section_type = 'test' then 'quiz' else 'text' end,
                case when s.section_type = 'page' then s.page_content when s.section_type = 'faq' then '' end,
                v_next, coalesce(s.thumbnail_url, ''), true, false,
                case when s.section_type in ('page', 'faq') then coalesce(s.faq_items, '[]'::jsonb) else '[]'::jsonb end,
                case when s.section_type = 'page' then coalesce(s.config -> 'parts', '[]'::jsonb) else '[]'::jsonb end,
                coalesce((s.config ->> 'test_required')::boolean, true))
        returning id into v_new;
        insert into day_module_map (link_id, kind, a_id, b_id) values (v_link.id, 'item', s.id, v_new);
        if s.section_type in ('test', 'page') and s.assessment_id is not null then perform _pcm_clone_assessment(s.assessment_id, v_company, v_new); end if;
        v_added := v_added + 1;
      elsif exists (select 1 from lessons where id = v_pair) then
        update lessons set lesson_title = s.title, thumbnail = coalesce(s.thumbnail_url, ''),
                           content = case when s.section_type = 'page' then s.page_content else content end,
                           faq_items = case when s.section_type in ('page', 'faq') then coalesce(s.faq_items, '[]'::jsonb) else faq_items end,
                           parts = case when s.section_type = 'page' then coalesce(s.config -> 'parts', '[]'::jsonb) else parts end,
                           test_required = case when s.section_type = 'page' then coalesce((s.config ->> 'test_required')::boolean, true) else test_required end
         where id = v_pair;
        if s.section_type in ('test', 'page') and s.assessment_id is not null then
          select a.id into v_dst_ass from assessments a where a.lesson_id = v_pair order by a.created_at limit 1;
          if v_dst_ass is null then
            perform _pcm_clone_assessment(s.assessment_id, v_company, v_pair);
          elsif exists (select 1 from day_module_map m where m.link_id = v_link.id and m.kind = 'assessment' and m.a_id = s.assessment_id and m.b_id = v_dst_ass) then
            perform _pcm_sync_assessment(s.assessment_id, v_dst_ass, v_company);
          end if;
        end if;
        v_updated := v_updated + 1;
      end if;   -- lesson deleted over there: stays deleted
    end loop;
  else
    -- Module -> Day : name, description, picture (where the day lives is never touched)
    update induction_days set title = m.module_name, description = m.description, thumbnail_url = nullif(m.thumbnail, ''), updated_at = now()
      from modules m where m.id = p_from and induction_days.id = p_to;
    for l in select * from lessons where module_id = p_from and lesson_type in ('text', 'quiz') and coalesce(active, true) order by display_order, lesson_title, id loop
      select m.a_id into v_pair from day_module_map m where m.link_id = v_link.id and m.kind = 'item' and m.b_id = l.id;
      if v_pair is null then
        select coalesce(max(display_order), 0) + 1 into v_next from induction_day_sections where day_id = p_to;
        insert into induction_day_sections (company_id, day_id, section_type, title, display_order, page_content, thumbnail_url, faq_items, config)
        values (v_company, p_to, case when l.lesson_type = 'text' then 'page' else 'test' end, l.lesson_title, v_next,
                case when l.lesson_type = 'text' then l.content end, nullif(l.thumbnail, ''),
                case when l.lesson_type = 'text' then coalesce(l.faq_items, '[]'::jsonb) else '[]'::jsonb end,
                case when l.lesson_type = 'text' then jsonb_build_object('parts', coalesce(l.parts, '[]'::jsonb), 'test_required', coalesce(l.test_required, true)) else '{}'::jsonb end)
        returning id into v_new;
        insert into day_module_map (link_id, kind, a_id, b_id) values (v_link.id, 'item', v_new, l.id);
        select a.id into v_src_ass from assessments a where a.lesson_id = l.id order by a.created_at limit 1;
        if v_src_ass is not null then
          update induction_day_sections set assessment_id = _pcm_clone_assessment(v_src_ass, v_company, null) where id = v_new;
        end if;
        v_added := v_added + 1;
      elsif exists (select 1 from induction_day_sections where id = v_pair) then
        select section_type into v_pair_type from induction_day_sections where id = v_pair;
        if v_pair_type = 'faq' then
          update induction_day_sections set title = l.lesson_title, thumbnail_url = nullif(l.thumbnail, ''), faq_items = coalesce(l.faq_items, '[]'::jsonb), updated_at = now() where id = v_pair;
        else
          update induction_day_sections set title = l.lesson_title, thumbnail_url = nullif(l.thumbnail, ''),
                                            page_content = case when l.lesson_type = 'text' then l.content else page_content end,
                                            faq_items = case when l.lesson_type = 'text' then coalesce(l.faq_items, '[]'::jsonb) else faq_items end,
                                            config = case when l.lesson_type = 'text'
                                                          then coalesce(config, '{}'::jsonb) || jsonb_build_object('parts', coalesce(l.parts, '[]'::jsonb), 'test_required', coalesce(l.test_required, true))
                                                          else config end,
                                            updated_at = now()
           where id = v_pair;
          select a.id into v_src_ass from assessments a where a.lesson_id = l.id order by a.created_at limit 1;
          select assessment_id into v_dst_ass from induction_day_sections where id = v_pair;
          if v_src_ass is not null then
            if v_dst_ass is null then
              update induction_day_sections set assessment_id = _pcm_clone_assessment(v_src_ass, v_company, null) where id = v_pair;
            elsif exists (select 1 from day_module_map m where m.link_id = v_link.id and m.kind = 'assessment' and m.b_id = v_src_ass and m.a_id = v_dst_ass) then
              perform _pcm_sync_assessment(v_src_ass, v_dst_ass, v_company);
            end if;
          end if;
        end if;
        v_updated := v_updated + 1;
      end if;   -- card deleted over there: stays deleted
    end loop;
  end if;

  perform _dmc_capture_new(v_link.id, v_a, v_temp);
  update day_module_links set fp_day = _dmc_fp_day(day_id), fp_module = _dmc_fp_module(module_id), last_synced_at = now() where id = v_link.id;
  return jsonb_build_object('updated', v_updated, 'added', v_added);
end $$;
