-- Course editor: the dark box around each chapter. Its border thickness (px) and colour are platform texts that the
-- platform owner changes from the course edit page (one setting for every company).
insert into public.platform_texts (key, value) values
  ('chapter_box_border_width', '2'),
  ('chapter_box_border_color', '#D4AF37')
on conflict (key) do nothing;
