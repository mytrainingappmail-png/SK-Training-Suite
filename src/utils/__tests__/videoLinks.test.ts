import { describe, expect, it } from 'vitest';
import { videoEmbed } from '../videoLinks';

const src = (u: string) => videoEmbed(u)?.src ?? null;

describe('video links', () => {
  it('knows the usual YouTube addresses', () => {
    const want = 'https://www.youtube.com/embed/dQw4w9WgXcQ';
    for (const u of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
      'https://youtube.com/shorts/dQw4w9WgXcQ?si=abc', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ]) expect(src(u)).toBe(want);
    expect(src('https://youtu.be/dQw4w9WgXcQ?t=1m30s')).toBe(`${want}?start=90`);
    expect(src('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45s')).toBe(`${want}?start=45`);
  });

  it('knows Vimeo, Loom, Drive and video files', () => {
    expect(src('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789');
    expect(src('https://vimeo.com/123456789/abc123')).toBe('https://player.vimeo.com/video/123456789?h=abc123');
    expect(src('https://www.loom.com/share/0123456789abcdef0123')).toBe('https://www.loom.com/embed/0123456789abcdef0123');
    expect(src('https://drive.google.com/file/d/1AbC_d-9/view?usp=sharing')).toBe('https://drive.google.com/file/d/1AbC_d-9/preview');
    expect(videoEmbed('https://x.supabase.co/storage/v1/object/public/a/b/Intro.MP4?t=1')?.kind).toBe('file');
  });

  it('leaves other links alone', () => {
    for (const u of [
      'https://example.com/page', 'https://www.youtube.com/@channel', 'https://www.youtube.com/results?search_query=x',
      'https://drive.google.com/drive/folders/abc', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'javascript:alert(1)', 'mailto:a@b.com', 'not a link', '', 'https://example.com/a.mp3',
    ]) expect(videoEmbed(u)).toBeNull();
  });
});
