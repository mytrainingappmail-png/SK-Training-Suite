-- Rollback: the app falls back to 2px gold when these are missing.
delete from public.platform_texts where key in ('chapter_box_border_width', 'chapter_box_border_color');
