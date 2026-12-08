-- ============================================================================
-- LEARNING EXPERIENCE: three things on the employee's reading screens, each with an ON/OFF switch per company that the
-- platform owner sets in Company Controls:
--   quick_check_enabled - the small question after a part (the question itself is stored with the part)
--   celebration_enabled - the "Congratulations!" screen when every part of a topic has been read
--   daily_card_enabled  - the "Today's 5 minutes" card on the employee's home page
-- Plus the wording of those screens as platform texts the owner can change.
-- ============================================================================

create table if not exists public.learning_settings (
  company_id           uuid primary key references public.companies(id) on delete cascade,
  quick_check_enabled  boolean not null default true,
  celebration_enabled  boolean not null default true,
  daily_card_enabled   boolean not null default true,
  updated_at           timestamptz not null default now()
);

alter table public.learning_settings enable row level security;

drop policy if exists learning_settings_own_select on public.learning_settings;
create policy learning_settings_own_select on public.learning_settings
  for select to authenticated using (company_id = public.current_employee_company_id());

revoke all on public.learning_settings from anon;
grant select on public.learning_settings to authenticated;

insert into public.learning_settings (company_id) select id from public.companies on conflict (company_id) do nothing;

-- show it in Company Controls (same list as the other feature settings, now with one more table)
create or replace function public.owner_controlled_settings_tables()
returns text[] language sql immutable as $$
  select array['quiz_settings', 'survey_settings', 'practice_settings', 'induction_settings', 'pt_settings', 'calling_app_settings', 'company_backup_settings', 'learning_settings']
$$;
grant execute on function public.owner_controlled_settings_tables() to authenticated;

insert into public.platform_texts (key, value) values
  ('celebrate_title',   'Congratulations!'),
  ('celebrate_message', 'You finished all {count} parts of this topic.'),
  ('daily_card_title',  'Today''s 5 minutes')
on conflict (key) do nothing;
