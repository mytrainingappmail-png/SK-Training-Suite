-- Course levels and learning-path difficulties were saved in different spellings ("Intermediate", "Beginner", "Beginner to Intermediate")
-- while the screens only know beginner / intermediate / advanced. A mismatch made the Level dropdown look like "Beginner" while the form
-- held something else, so choosing Beginner did nothing and saving asked for a level. Everything is written the one way now.
-- (10 courses: capital first letter -> lower case. 2 learning paths saved as "Beginner to Intermediate" -> beginner, the level they start at.)

update public.courses set level = lower(btrim(level))
 where level is not null and level <> lower(btrim(level)) and lower(btrim(level)) in ('beginner', 'intermediate', 'advanced');

update public.learning_paths set difficulty_level = 'beginner'
 where lower(btrim(difficulty_level)) like 'beginner%' and difficulty_level not in ('beginner', 'intermediate', 'advanced');
