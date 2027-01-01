import { afterEach, describe, expect, it, vi } from 'vitest';
import { lightAudio, mp3SoundFile } from '../mp3Sound';
import { joinedSamples, toPhoneWav } from '../phoneAudio';

const part = (samples: number[], rate = 24000) => ({ audio: btoa(String.fromCharCode(...new Uint8Array(new Int16Array(samples).buffer))), mime: `audio/L16;rate=${rate}` });
const tone = Array.from({ length: 24000 }, (_, i) => Math.round(Math.sin((i * 2 * Math.PI * 440) / 24000) * 8000)); // one second

afterEach(() => { vi.doUnmock('mediabunny'); vi.restoreAllMocks(); });

describe('AI voice as MP3', () => {
  it('keeps the quality the voice was made in, with a short gap between pieces', () => {
    const joined = joinedSamples([part([100, -100]), part([200])]);
    expect(joined.rate).toBe(24000);
    expect(joined.samples.length).toBe(2 + 7200 + 1);
  });

  it('makes a small .mp3', async () => {
    const file = await mp3SoundFile([part(tone)], 'call-1');
    expect(file.name).toBe('call-1.mp3');
    expect(file.type).toBe('audio/mpeg');
    expect(file.size).toBeGreaterThan(5000);
    expect(file.size).toBeLessThan(10000); // 64 kbps is 8 KB a second; the .wav was 16 KB
  });

  it('stores the .wav as before when MP3 cannot be made', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.doMock('mediabunny', () => { throw new Error('not available'); });
    vi.resetModules();
    const fresh = await import('../mp3Sound');
    const file = await fresh.mp3SoundFile([part(tone)], 'call-2');
    expect(file.name).toBe('call-2.wav');
    expect(file.type).toBe('audio/wav');
  });

  it('still reports parts that do not match', async () => {
    await expect(mp3SoundFile([part([1], 24000), part([1], 16000)], 'x')).rejects.toThrow('did not match');
  });
});

describe('uploaded recordings', () => {
  const wav = new File([toPhoneWav(Int16Array.from(tone), 24000) as BlobPart], 'my-call.wav', { type: 'audio/wav' });

  it('stores a .wav as a smaller .mp3', async () => {
    const out = await lightAudio(wav);
    expect(out.name).toBe('my-call.mp3');
    expect(out.type).toBe('audio/mpeg');
    expect(out.size).toBeLessThan(wav.size * 0.75);
  });

  it('never compresses an MP3 or M4A a second time', async () => {
    const mp3 = new File([new Uint8Array(9000)], 'a.mp3', { type: 'audio/mpeg' });
    const m4a = new File([new Uint8Array(9000)], 'a.m4a', { type: 'audio/mp4' });
    expect(await lightAudio(mp3)).toBe(mp3);
    expect(await lightAudio(m4a)).toBe(m4a);
  });

  it('keeps a .wav it cannot read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = new File([new Uint8Array(100)], 'broken.wav', { type: 'audio/wav' });
    expect(await lightAudio(broken)).toBe(broken);
  });
});
