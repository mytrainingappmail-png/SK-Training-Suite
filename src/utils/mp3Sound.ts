// The AI voice is stored as MP3, made straight from the sound the voice service sent (24 kHz): about half the size of
// the old phone-quality .wav, and clearer. The encoder is loaded only at this moment. If a browser cannot make MP3,
// the .wav is stored as before, so making audio never fails because of this.

import { joinedSamples, joinedSoundFile } from './phoneAudio';

export const VOICE_BITRATE = 64000; // high for one speaking voice: no audible loss

async function encodeMp3(samples: Int16Array, rate: number): Promise<ArrayBuffer> {
  const { AudioSample, AudioSampleSource, BufferTarget, Mp3OutputFormat, Output, Quality, canEncodeAudio } = await import('mediabunny');
  if (!(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const source = new AudioSampleSource({ codec: 'mp3', quality: new Quality({ bitrate: VOICE_BITRATE }) });
  output.addAudioTrack(source);
  await output.start();
  const sound = new AudioSample({ data: samples, format: 's16', numberOfChannels: 1, sampleRate: rate, timestamp: 0 });
  await source.add(sound);
  sound.close();
  await output.finalize();
  const bytes = output.target.buffer;
  if (!bytes || !bytes.byteLength) throw new Error('empty sound');
  return bytes;
}

/** Several pieces of speech (one after another) as one .mp3 file (.wav if this browser cannot make MP3). */
export async function mp3SoundFile(parts: { audio: string; mime: string }[], name: string): Promise<File> {
  const { samples, rate } = joinedSamples(parts); // mismatched parts are reported, not hidden by the fallback
  try {
    return new File([await encodeMp3(samples, rate)], `${name}.mp3`, { type: 'audio/mpeg' });
  } catch (e) {
    console.warn('[mp3Sound] MP3 not possible here, keeping .wav:', e);
    return joinedSoundFile(parts, name);
  }
}

const isWav = (file: File) => /\.wav$/i.test(file.name) || /^audio\/(x-|vnd\.)?wave?$/i.test(file.type);

/**
 * An uploaded .wav (uncompressed, very heavy) stored as a high-quality MP3. Only .wav: an MP3 or M4A is already
 * compressed and compressing it again would lose quality. Returns the file as chosen when there is nothing to gain
 * or this browser cannot do it.
 */
export async function lightAudio(file: File): Promise<File> {
  if (!isWav(file)) return file;
  try {
    const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp3OutputFormat, Output, Quality, canEncodeAudio } = await import('mediabunny');
    if (!(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track) return file;
    const channels = Math.min(2, await track.getNumberOfChannels());
    const rate = Math.min(48000, await track.getSampleRate()); // MP3 goes no higher
    const bitrate = channels === 2 ? 160000 : rate > 24000 ? 96000 : VOICE_BITRATE;
    const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
    const conversion = await Conversion.init({
      input, output, showWarnings: false,
      audio: { codec: 'mp3', quality: new Quality({ bitrate }), numberOfChannels: channels, sampleRate: rate },
    });
    if (!conversion.isValid) return file;
    await conversion.execute();
    const bytes = output.target.buffer;
    if (!bytes || !bytes.byteLength || bytes.byteLength > file.size * 0.75) return file;
    return new File([bytes], file.name.replace(/\.wav$/i, '') + '.mp3', { type: 'audio/mpeg' });
  } catch (e) {
    console.warn('[mp3Sound] could not make this recording lighter, keeping it as it is:', e);
    return file;
  }
}
