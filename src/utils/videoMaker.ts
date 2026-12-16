// Video Studio (platform owner): draws explainer-video slides on a canvas and packs them, with the spoken
// narration, into an MP4 file - all inside the browser. Nothing is uploaded; the owner downloads the file.

import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, QUALITY_MEDIUM, getFirstEncodableAudioCodec } from 'mediabunny';
import { readPcm } from './phoneAudio';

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
export function drawFrame(ctx: CanvasRenderingContext2D, scenes: VideoScene[], items: TimelineItem[], t: number, theme: VideoTheme, footer: string): void {
  const w = VIDEO_W, h = VIDEO_H;
  let i = items.findIndex((it) => t >= it.start && t < it.end);
  if (i < 0) i = t < 0 ? 0 : items.length - 1;
  const scene = scenes[i];
  const it = items[i];
  const u = Math.max(0, t - it.start);
  const len = it.end - it.start;

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, theme.from);
  g.addColorStop(1, theme.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = theme.accent;
  ctx.beginPath(); ctx.arc(w - 120, 90, 230, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(80, h - 40, 150, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  const pad = 80;
  const hasImage = !!scene.image;
  const textW = hasImage ? 640 : w - pad * 2;

  // title
  const tIn = ease(u / 0.5);
  ctx.globalAlpha = tIn;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(pad, 92 + (1 - tIn) * 20, 70, 6);
  ctx.fillStyle = theme.text;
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
    ctx.fillStyle = theme.accent;
    ctx.beginPath(); ctx.arc(pad + 10, y + 21 + (1 - a) * 10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.text;
    for (const line of wrap(ctx, p, textW - 40)) { ctx.fillText(line, pad + 36, y + (1 - a) * 10); y += 46; }
    y += 14;
    ctx.globalAlpha = 1;
  });

  // picture (the owner's own), kept whole inside its frame
  if (scene.image) {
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
  ctx.fillStyle = theme.text;
  ctx.globalAlpha = 0.7;
  ctx.font = '400 22px "Segoe UI", Arial, sans-serif';
  if (footer) ctx.fillText(footer, pad, h - 56);
  ctx.textAlign = 'right';
  ctx.fillText(`${i + 1} / ${scenes.length}`, w - pad, h - 56);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
  const total = items[items.length - 1].end;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, h - 8, (w * Math.min(t, total)) / total, 8);
}

export interface RenderResult { blob: Blob; audioCodec: string }

export async function renderMp4(opts: {
  scenes: VideoScene[]; items: TimelineItem[]; total: number; audio: AudioBuffer; theme: VideoTheme; footer: string;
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
  for (let f = 0; f < frames; f += 1) {
    if (opts.signal.aborted) { await output.cancel(); throw new Error('Stopped.'); }
    drawFrame(ctx, opts.scenes, opts.items, f / FPS, opts.theme, opts.footer);
    await video.add(f / FPS, 1 / FPS);
    if (f % 25 === 0) { opts.onProgress(f / frames); await new Promise((r) => setTimeout(r)); }
  }
  video.close();
  await output.finalize();
  const bytes = (output.target as BufferTarget).buffer;
  if (!bytes) throw new Error('The video file could not be finished.');
  return { blob: new Blob([bytes], { type: 'video/mp4' }), audioCodec };
}
