-- "Test rules for all chapters": what the admin chose for every test of a course, so tests added later follow the same.
-- Keys: required, attempts, minutes, passPercent, shuffleQuestions, shuffleOptions (a missing / null key = leave as it is).
-- The "next lesson stays locked" switch uses the existing column courses.test_compulsory_after_module.
alter table public.courses add column if not exists test_rules jsonb;
comment on column public.courses.test_rules is 'Admin-chosen rules for every chapter test of this course (null = none chosen)';
