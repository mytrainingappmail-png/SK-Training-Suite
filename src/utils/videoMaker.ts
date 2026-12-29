// Video Studio (platform owner): draws explainer-video slides on a canvas and packs them, with the spoken
// narration, into an MP4 file - all inside the browser. Nothing is uploaded; the owner downloads the file.

import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, QUALITY_MEDIUM, getFirstEncodableAudioCodec } from 'mediabunny';
import { readPcm } from './phoneAudio';
import { drawMedia, drawMotion, openClipFrames, type ClipFrames, type SceneClip } from './videoBackground';

export const VIDEO_W = 1280;
export const VIDEO_H = 720;
const FPS = 25;
const LEAD = 0.3;
const TAIL = 0.7;
const MASTER_RATE = 24000;

export interface VideoTheme { id: string; name: string; from: string; to: string; accent: string; text: string }

export const VIDEO_THEMES: VideoTheme[] = [
  { id: 'navy', name: 'Navy & gold', from: '#0F172A', to: '#1E3A5F', accent: '#F5B82E', text: '#FFFFFF' },
  { id: 'ocean', name: 'Ocean blue', from: '#0B3C73', to: '#1D74C9', accent: '#7DE3FF', text: '#FFFFFF' },
  { id: 'forest', name: 'Forest green', from: '#0B3B2E', to: '#1F7A5A', accent: '#FFD166', text: '#FFFFFF' },
  { id: 'light', name: 'Clean white', from: '#FFFFFF', to: '#E8EEF8', accent: '#2F4FD8', text: '#0F172A' },
];

export interface VideoScene {
  title: string;
  points: string[];
  /** seconds of narration (0 when there is no voice yet) */
  seconds: number;
  image?: ImageBitmap | null;
  /** the picture fills the screen behind the words (otherwise it sits in a box beside them) */
  fullImage?: boolean;
  /** a video clip behind the words, without its own sound */
  clip?: SceneClip | null;
}

export interface DrawOptions {
  /** drifting design behind scenes that have no full picture or clip */
  motion?: boolean;
  /** the clip picture of this moment (the clip's first picture is used when missing) */
  frame?: CanvasImageSource | null;
}

/** The scene on screen at time t. */
export function sceneAt(items: TimelineItem[], t: number): number {
  const i = items.findIndex((it) => t >= it.start && t < it.end);
  if (i >= 0) return i;
  return t < 0 ? 0 : items.length - 1;
}

export interface TimelineItem { start: number; end: number; audioStart: number }

/** When every scene starts: a short breath before the voice and after it. */
export function buildTimeline(scenes: { seconds: number }[]): { items: TimelineItem[]; total: number } {
  let at = 0;
  const items = scenes.map((s) => {
    const length = Math.max(2, s.seconds) + LEAD + TAIL;
    const item = { start: at, end: at + length, audioStart: at + LEAD };
    at += length;
    return item;
  });
  return { items, total: at };
}

/** The narration of all scenes laid on one sound track. */
export function masterAudio(sounds: ({ audio: Uint8Array; mime: string } | null)[], items: TimelineItem[], total: number): AudioBuffer {
  const buffer = new AudioBuffer({ numberOfChannels: 1, sampleRate: MASTER_RATE, length: Math.max(1, Math.ceil(total * MASTER_RATE)) });
  const out = buffer.getChannelData(0);
  sounds.forEach((sound, i) => {
    if (!sound) return;
    const { samples, rate } = readPcm(sound.audio, sound.mime);
    const offset = Math.round(items[i].audioStart * MASTER_RATE);
    const n = Math.floor((samples.length * MASTER_RATE) / rate);
    for (let k = 0; k < n && offset + k < out.length; k += 1) {
      const at = (k * rate) / MASTER_RATE;
      const a = Math.floor(at);
      const b = Math.min(samples.length - 1, a + 1);
      out[offset + k] = (samples[a] + (samples[b] - samples[a]) * (at - a)) / 32768;
    }
  });
  return buffer;
}

export function secondsOf(sound: { audio: Uint8Array; mime: string }): number {
  const { samples, rate } = readPcm(sound.audio, sound.mime);
  return samples.length / rate;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxWidth) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** One picture of the video at time t (seconds). */
export function drawFrame(ctx: CanvasRenderingContext2D, scenes: VideoScene[], items: TimelineItem[], t: number, theme: VideoTheme, footer: string, options: DrawOptions = {}): void {
  const w = VIDEO_W, h = VIDEO_H;
  const i = sceneAt(items, t);
  const scene = scenes[i];
  const it = items[i];
  const u = Math.max(0, t - it.start);
  const len = it.end - it.start;
  const hasWords = !!scene.title.trim() || scene.points.length > 0;
  const media = scene.clip ? options.frame ?? scene.clip.poster : scene.fullImage ? scene.image ?? null : null;
  // on top of a picture or clip the words are always white
  const textColour = media ? '#FFFFFF' : theme.text;
  const accent = media && theme.text !== '#FFFFFF' ? '#F5B82E' : theme.accent;

  if (media) {
    // a still picture zooms in slowly; a clip moves by itself
    drawMedia(ctx, media, w, h, scene.clip ? 1 : 1 + 0.06 * Math.min(1, u / len), hasWords);
  } else {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, theme.from);
    g.addColorStop(1, theme.to);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (options.motion) {
      drawMotion(ctx, t, w, h, theme.accent);
    } else {
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = theme.accent;
      ctx.beginPath(); ctx.arc(w - 120, 90, 230, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(80, h - 40, 150, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  const pad = 80;
  const beside = !media && !!scene.image;
  const textW = beside || media ? 640 : w - pad * 2;
  if (media) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8; }

  // title
  const tIn = ease(u / 0.5);
  ctx.globalAlpha = tIn;
  ctx.fillStyle = accent;
  if (scene.title.trim()) ctx.fillRect(pad, 92 + (1 - tIn) * 20, 70, 6);
  ctx.fillStyle = textColour;
  ctx.font = '700 54px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'top';
  let y = 116 + (1 - tIn) * 20;
  for (const line of wrap(ctx, scene.title, textW)) { ctx.fillText(line, pad, y); y += 66; }
  ctx.globalAlpha = 1;

  // points appear one after another while the voice speaks
  y += 22;
  ctx.font = '400 34px "Segoe UI", Arial, sans-serif';
  const n = scene.points.length;
  scene.points.forEach((p, k) => {
    const shownAt = 0.9 + (k * Math.max(1, len - 2.2)) / Math.max(1, n);
    const a = ease((u - shownAt) / 0.45);
    if (a <= 0) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(pad + 10, y + 21 + (1 - a) * 10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = textColour;
    for (const line of wrap(ctx, p, textW - 40)) { ctx.fillText(line, pad + 36, y + (1 - a) * 10); y += 46; }
    y += 14;
    ctx.globalAlpha = 1;
  });

  // picture (the owner's own) beside the words, kept whole inside its frame
  if (beside && scene.image) {
    const bx = 760, by = 110, bw = 440, bh = 440;
    const img = scene.image;
    const s = Math.min(bw / img.width, bh / img.height);
    const dw = img.width * s, dh = img.height * s;
    const dx = bx + (bw - dw) / 2, dy = by + (bh - dh) / 2;
    ctx.globalAlpha = ease(u / 0.7);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 30;
    ctx.beginPath(); ctx.roundRect(dx, dy, dw, dh, 24); ctx.clip();
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // footer and progress
  ctx.fillStyle = textColour;
  ctx.globalAlpha = 0.7;
  ctx.font = '400 22px "Segoe UI", Arial, sans-serif';
  if (footer) ctx.fillText(footer, pad, h - 56);
  ctx.textAlign = 'right';
  ctx.fillText(`${i + 1} / ${scenes.length}`, w - pad, h - 56);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
  const total = items[items.length - 1].end;
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = accent;
  ctx.fillRect(0, h - 8, (w * Math.min(t, total)) / total, 8);
}

export interface RenderResult { blob: Blob; audioCodec: string }

export async function renderMp4(opts: {
  scenes: VideoScene[]; items: TimelineItem[]; total: number; audio: AudioBuffer; theme: VideoTheme; footer: string;
  motion?: boolean;
  onProgress: (fraction: number) => void; signal: AbortSignal;
}): Promise<RenderResult> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make videos. Please use Google Chrome or Microsoft Edge on a computer.');
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 1, sampleRate: MASTER_RATE });
  if (!audioCodec) throw new Error('This browser cannot put sound into a video. Please use Google Chrome or Microsoft Edge on a computer.');

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The drawing area could not be started.');

  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_MEDIUM });
  output.addVideoTrack(video, { frameRate: FPS });
  const sound = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_MEDIUM });
  output.addAudioTrack(sound);
  await output.start();
  await sound.add(opts.audio);
  sound.close();

  const frames = Math.ceil(opts.total * FPS);
  const sceneOfFrame = Array.from({ length: frames }, (_, f) => sceneAt(opts.items, f / FPS));
  let reader: ClipFrames | null = null;
  let clipPicture: CanvasImageSource | null = null;
  try {
    for (let f = 0; f < frames; f += 1) {
      if (opts.signal.aborted) throw new Error('Stopped.');
      const at = sceneOfFrame[f];
      if (f === 0 || at !== sceneOfFrame[f - 1]) {
        await reader?.close();
        reader = null;
        clipPicture = null;
        const clip = opts.scenes[at].clip;
        if (clip) {
          const times: number[] = [];
          for (let k = f; k < frames && sceneOfFrame[k] === at; k += 1) times.push(k / FPS - opts.items[at].start);
          reader = await openClipFrames(clip, times);
        }
      }
      if (reader) clipPicture = (await reader.next()) ?? clipPicture;
      drawFrame(ctx, opts.scenes, opts.items, f / FPS, opts.theme, opts.footer, { motion: opts.motion, frame: clipPicture });
      await video.add(f / FPS, 1 / FPS);
      if (f % 25 === 0) { opts.onProgress(f / frames); await new Promise((r) => setTimeout(r)); }
    }
  } catch (e) {
    await output.cancel();
    throw e;
  } finally {
    await reader?.close();
  }
  video.close();
  await output.finalize();
  const bytes = (output.target as BufferTarget).buffer;
  if (!bytes) throw new Error('The video file could not be finished.');
  return { blob: new Blob([bytes], { type: 'video/mp4' }), audioCodec };
}
