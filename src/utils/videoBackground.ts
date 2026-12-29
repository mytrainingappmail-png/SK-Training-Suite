// What moves behind the words in Video Studio: a full-screen picture with a slow zoom, a video clip of the owner's, or a
// drawn design that drifts. Everything is drawn in the browser; a clip is read from the owner's own file.

import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputVideoTrack } from 'mediabunny';

/** A video clip behind one scene. Only its pictures are used - its own sound is never put into the video. */
export interface SceneClip {
  name: string;
  file: Blob;
  /** object URL of `file`, for the live preview */
  url: string;
  duration: number;
  /** first frame, shown in the still preview */
  poster: ImageBitmap;
}

export const CLIP_MAX_BYTES = 200 * 1024 * 1024;
const CLIP_PROBLEM = 'This video clip could not be opened. Please use an MP4 file (the normal kind, H.264).';
const CLIP_WIDEST = 1280;

/** A short clip starts again from the beginning while the voice is still speaking. */
export function clipTime(seconds: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return Math.max(0, seconds) % duration;
}

export interface MediaPlace { cover: boolean; x: number; y: number; w: number; h: number }

/**
 * Where a picture or clip goes on a full screen. One that is nearly the shape of the screen fills it; any other is shown
 * WHOLE (never cut) over a soft blurred copy of itself. A square or tall one moves to the right when there are words.
 */
export function placeMedia(sw: number, sh: number, w: number, h: number, hasWords: boolean): MediaPlace {
  const fit = Math.min(w / sw, h / sh);
  if (sw * fit * sh * fit >= w * h * 0.86) {
    const s = Math.max(w / sw, h / sh);
    return { cover: true, x: (w - sw * s) / 2, y: (h - sh * s) / 2, w: sw * s, h: sh * s };
  }
  if (hasWords && sw / sh < 1.2) {
    const area = { x: w * 0.585, y: h * 0.07, w: w * 0.375, h: h * 0.82 };
    const s = Math.min(area.w / sw, area.h / sh);
    return { cover: false, x: area.x + (area.w - sw * s) / 2, y: area.y + (area.h - sh * s) / 2, w: sw * s, h: sh * s };
  }
  return { cover: false, x: (w - sw * fit) / 2, y: (h - sh * fit) / 2, w: sw * fit, h: sh * fit };
}

function sizeOf(src: CanvasImageSource): { w: number; h: number } {
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  const s = src as { width: number; height: number };
  return { w: s.width, h: s.height };
}

let small: HTMLCanvasElement | null = null;
let middle: HTMLCanvasElement | null = null;

/** A blurred, screen-filling copy (made by shrinking and growing, which every browser can do). */
function drawBlurred(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, w: number, h: number) {
  small ??= Object.assign(document.createElement('canvas'), { width: 48, height: 27 });
  middle ??= Object.assign(document.createElement('canvas'), { width: 240, height: 135 });
  const a = small.getContext('2d');
  const b = middle.getContext('2d');
  if (!a || !b) return;
  const s = Math.max(small.width / sw, small.height / sh);
  a.drawImage(src, (small.width - sw * s) / 2, (small.height - sh * s) / 2, sw * s, sh * s);
  b.imageSmoothingQuality = 'high';
  b.drawImage(small, 0, 0, middle.width, middle.height);
  ctx.drawImage(middle, 0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(0, 0, w, h);
}

/** The picture or clip frame behind a scene, with dark shading where the words will be. `zoom` 1 = no zoom. */
export function drawMedia(ctx: CanvasRenderingContext2D, src: CanvasImageSource, w: number, h: number, zoom: number, hasWords: boolean): void {
  const size = sizeOf(src);
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, w, h);
  if (size.w && size.h) {
    const p = placeMedia(size.w, size.h, w, h, hasWords);
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    if (!p.cover) drawBlurred(ctx, src, size.w, size.h, w, h);
    const z = p.cover ? zoom : 1 + (zoom - 1) / 2;
    ctx.drawImage(src, p.x - (p.w * (z - 1)) / 2, p.y - (p.h * (z - 1)) / 2, p.w * z, p.h * z);
    ctx.restore();
  }
  if (hasWords) {
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(5,8,18,0.86)');
    side.addColorStop(0.45, 'rgba(5,8,18,0.70)');
    side.addColorStop(0.65, 'rgba(5,8,18,0.30)');
    side.addColorStop(0.82, 'rgba(5,8,18,0)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, w, h);
  }
  const bottom = ctx.createLinearGradient(0, h - 120, 0, h);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, h - 120, w, 120);
}

/** The drifting design drawn over the plain colours: soft circles, rings, rising dots and two slow waves. */
export function drawMotion(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, colour: string): void {
  ctx.save();
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  const orbs = [[0.86, 0.14, 220], [0.08, 0.9, 170], [0.62, 0.8, 90], [0.74, 0.46, 56]];
  orbs.forEach(([fx, fy, r], k) => {
    const x = w * fx + Math.sin(t * 0.32 + k * 1.7) * 80;
    const y = h * fy + Math.cos(t * 0.27 + k) * 60;
    const size = r * (1 + 0.09 * Math.sin(t * 0.7 + k));
    ctx.globalAlpha = 0.09;
    ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, size * 1.3, t * 0.4 + k, t * 0.4 + k + Math.PI * 1.3); ctx.stroke();
  });
  for (let k = 0; k < 34; k += 1) {
    const x = ((k * 211.7) % w) + Math.sin(t * 0.8 + k) * 14;
    const y = h - ((t * (16 + (k % 5) * 7) + k * 97) % (h + 40)) + 20;
    ctx.globalAlpha = 0.12 + (k % 4) * 0.06;
    ctx.beginPath(); ctx.arc(x, y, 2 + (k % 3), 0, Math.PI * 2); ctx.fill();
  }
  [0, 1].forEach((n) => {
    ctx.globalAlpha = 0.07;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 32) ctx.lineTo(x, h - 70 - n * 30 + Math.sin(x / 190 + t * (0.7 + n * 0.35) + n * 2) * 26);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

async function openTrack(file: Blob): Promise<{ input: Input; track: InputVideoTrack; width: number }> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error(CLIP_PROBLEM);
    const dw = await track.getDisplayWidth();
    const dh = await track.getDisplayHeight();
    return { input, track, width: Math.round(dw * Math.min(1, CLIP_WIDEST / Math.max(dw, dh))) };
  } catch {
    input.dispose();
    throw new Error(CLIP_PROBLEM);
  }
}

/** Checks the owner's clip can be read and takes its first frame. */
export async function loadClip(file: File): Promise<SceneClip> {
  if (file.size > CLIP_MAX_BYTES) throw new Error('This video clip is too big (over 200 MB). Please use a shorter one.');
  const { input, track, width } = await openTrack(file);
  try {
    const first = await track.getFirstTimestamp();
    const duration = (await track.computeDuration()) - first;
    const frame = await new CanvasSink(track, { width }).getCanvas(first);
    if (!frame || !(duration > 0)) throw new Error(CLIP_PROBLEM);
    const poster = await createImageBitmap(frame.canvas);
    return { name: file.name, file, url: URL.createObjectURL(file), duration, poster };
  } finally {
    input.dispose();
  }
}

export interface ClipFrames { next: () => Promise<CanvasImageSource | null>; close: () => Promise<void> }

/** The clip's frames for one scene, one per video frame; `times` are seconds into the scene. */
export async function openClipFrames(clip: SceneClip, times: number[]): Promise<ClipFrames> {
  const { input, track, width } = await openTrack(clip.file);
  const first = await track.getFirstTimestamp();
  const reader = new CanvasSink(track, { width, poolSize: 2 }).canvasesAtTimestamps(times.map((t) => first + clipTime(t, clip.duration)));
  return {
    next: async () => (await reader.next()).value?.canvas ?? null,
    close: async () => { await reader.return(); input.dispose(); },
  };
}
