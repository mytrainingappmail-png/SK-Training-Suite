-- Undo 20261220100000_engagement_features.sql
-- WARNING: deleting training_ratings / revision_progress removes the ratings and revision history people have saved.
drop function if exists public.revision_answer(uuid, boolean, text);
drop function if exists public.my_revision_count(text);
drop function if exists public.my_revision_due(text, integer);
drop table if exists public.revision_progress;
drop table if exists public.training_ratings;
drop function if exists public.team_learning_activity(text, integer);
drop function if exists public.my_learning_days(text);
alter table public.learning_settings
  drop column if exists streak_enabled,
  drop column if exists tasks_enabled,
  drop column if exists rating_enabled,
  drop column if exists revision_enabled;
drop function if exists public.safe_tz(text);
