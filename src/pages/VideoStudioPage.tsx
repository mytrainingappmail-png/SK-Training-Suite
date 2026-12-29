// Video Studio (platform owner only): describe a topic -> the AI plans the scenes -> correct them -> a voice reads each
// scene -> preview -> make an MP4 and download it. Nothing is stored on the server.

import { useEffect, useMemo, useRef, useState } from 'react';
import SectionHeroBanner from '../components/learning/SectionHeroBanner';
import { callAudio } from '../services/callAudio';
import { HINGLISH_BATCH, batchesOf } from '../utils/longScript';
import VoiceSample from '../components/shared/VoiceSample';
import { narrationFromRecording, startRecording } from '../utils/ownVoice';
import { VOICES } from '../utils/voices';
import { isPlatformOwner } from '../services/platformTexts/platformTextService';
import {
  VIDEO_H, VIDEO_THEMES, VIDEO_W, buildTimeline, drawFrame, masterAudio, renderMp4, sceneAt, secondsOf, type VideoScene,
} from '../utils/videoMaker';
import { loadClip, type SceneClip } from '../utils/videoBackground';

interface Sound { audio: Uint8Array; mime: string; key: string }
interface Scene { id: number; title: string; points: string; narration: string; image: ImageBitmap | null; fullImage: boolean; clip: SceneClip | null; sound: Sound | null }

const INPUT = 'w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40';
const BTN = 'rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';
const MAIN = `${BTN} bg-indigo-600 text-white hover:bg-indigo-700`;
const SOFT = `${BTN} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`;

let nextId = 1;
const newScene = (title = '', points = '', narration = ''): Scene => ({ id: nextId++, title, points, narration, image: null, fullImage: true, clip: null, sound: null });
const voiceKey = (s: Scene, voice: string, language: string) => `${voice}|${language}|${s.narration.trim()}`;
const pointsOf = (s: Scene) => s.points.split('\n').map((p) => p.trim()).filter(Boolean);
/** A scene with a picture or clip behind it may have no heading; a plain slide always shows one. */
const viewOf = (s: Scene, seconds: number): VideoScene => ({
  title: s.title || (s.clip || (s.image && s.fullImage) ? '' : 'Untitled scene'), points: pointsOf(s),
  image: s.image, fullImage: s.fullImage, clip: s.clip, seconds,
});
const freeClip = (clip: SceneClip | null) => { if (clip) URL.revokeObjectURL(clip.url); };

/** True when the text reads like a description of a filmed scene rather than a topic to explain. */
function looksLikeFilmScene(text: string): boolean {
  const t = text.toLowerCase();
  if (t.length < 25) return false;
  const people = /\b(boy|girl|man|woman|men|women|guy|couple|boyfriend|girlfriend|child|kid|actor|actress)\b/.test(t);
  const motion = /\b(slow[- ]?motion|hug(s|ged|ging)?|running|runs|walks?|walking|coming|jump(s|ed|ing)?|thrown|throws?|catch(es)?|lift(s|ed|ing)?|dance|dancing|fight(s|ing)?|chase|flying|flies|kiss(es|ed)?|cinematic|camera|drone shot|close[- ]?up|real video|realistic video|movie|film)\b/.test(t);
  return (people && motion) || /\b(slow[- ]?motion|cinematic|drone shot|real video|realistic video)\b/.test(t);
}

export default function VideoStudioPage() {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<'english' | 'hinglish'>('english');
  const [minutes, setMinutes] = useState(2);
  const [voice, setVoice] = useState('Kore');
  const [themeId, setThemeId] = useState('navy');
  const [motion, setMotion] = useState(true);
  const [footer, setFooter] = useState('');
  const [alsoHinglish, setAlsoHinglish] = useState(true);
  const [name, setName] = useState('');
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const abortRef = useRef<AbortController | null>(null);
  const recorderRef = useRef<{ stop: () => Promise<Blob> } | null>(null);
  const [recordingId, setRecordingId] = useState<number | null>(null);

  useEffect(() => { void isPlatformOwner().then(setOwner, () => setOwner(false)); }, []);
  useEffect(() => () => { stopRef.current(); abortRef.current?.abort(); }, []);
  // the clips' temporary addresses are given back when the page is left
  const scenesRef = useRef<Scene[]>([]);
  useEffect(() => { scenesRef.current = scenes; }, [scenes]);
  useEffect(() => () => { scenesRef.current.forEach((s) => freeClip(s.clip)); }, []);

  const theme = VIDEO_THEMES.find((t) => t.id === themeId) ?? VIDEO_THEMES[0];
  const drawable: VideoScene[] = useMemo(() => scenes.map((s) => viewOf(
    s, s.sound ? secondsOf(s.sound) : Math.max(3, s.narration.trim().split(/\s+/).length / 2.2),
  )), [scenes]);
  const timeline = useMemo(() => buildTimeline(drawable), [drawable]);
  const minutesText = `${Math.floor(timeline.total / 60)}:${String(Math.round(timeline.total % 60)).padStart(2, '0')}`;

  // the slide of the chosen scene, as it will look in the video
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || playing || !drawable.length) return;
    const at = Math.min(selected, drawable.length - 1);
    const item = timeline.items[at];
    drawFrame(ctx, drawable, timeline.items, item.end - 0.1, theme, footer, { motion });
  }, [drawable, timeline, selected, theme, footer, motion, playing]);

  const patch = (id: number, change: Partial<Scene>) => setScenes((all) => all.map((s) => (s.id === id ? { ...s, ...change } : s)));

  async function work<T>(label: string, job: () => Promise<T>): Promise<T | undefined> {
    setBusy(label); setProblem(''); setNote('');
    try { return await job(); } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      return undefined;
    } finally { setBusy(''); setProgress(null); }
  }

  const plan = () => void work('Planning the scenes…', async () => {
    const r = await callAudio({ action: 'scenes', prompt: topic, language, minutes });
    const list = r.scenes as unknown as { title: string; points: string[]; narration: string }[];
    scenes.forEach((s) => freeClip(s.clip));
    setScenes(list.map((x) => newScene(x.title, x.points.join('\n'), x.narration)));
    setSelected(0);
    if (!name) setName(topic.trim().slice(0, 50));
  });

  /** Voices only the scenes that are new or changed. Returns the sounds, or null if it failed.
   * `keep` false = a throw-away set of scenes (the Hinglish copy): nothing is written back to the screen. */
  async function voices(list: Scene[] = scenes, lang: string = language, keep = true, label = 'Voice'): Promise<Sound[] | null> {
    const out: Sound[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const s = list[i];
      const key = voiceKey(s, voice, lang);
      if (s.sound?.key.startsWith('own|')) { out.push(s.sound); continue; } // the owner's own voice stays as it is
      if (!s.narration.trim()) throw new Error(`Scene ${i + 1} has nothing to say. Write its narration or remove the scene.`);
      if (s.sound?.key === key) { out.push(s.sound); continue; }
      setBusy(`${label} ${i + 1} of ${list.length}…`);
      const r = await callAudio({ action: 'speech', script: s.narration.trim(), language: lang, callerVoice: voice, narrator: true });
      const sound = { audio: Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0)), mime: r.mime, key };
      out.push(sound);
      if (keep) setScenes((all) => all.map((x) => (x.id === s.id ? { ...x, sound } : x)));
    }
    return out;
  }

  // the timeline of the voiced scenes (the state above is not updated yet inside the same click)
  function planned(sounds: Sound[], list: Scene[] = scenes) {
    const view = list.map((s, i) => viewOf(s, secondsOf(sounds[i])));
    return { view, ...buildTimeline(view) };
  }

  /** The same scenes with their headings, points and narration in Hinglish (pictures kept). A scene with the owner's own
   * voice gets the AI voice in this copy, because an English recording cannot be turned into Hinglish. */
  async function hinglishScenes(): Promise<Scene[]> {
    const flat: string[] = [];
    scenes.forEach((s) => { flat.push(s.title, ...pointsOf(s), s.narration); });
    const done: string[] = [];
    for (const group of batchesOf(flat, HINGLISH_BATCH)) {
      setBusy('Making the Hinglish version of the words…');
      const part = group.map((i) => flat[i]);
      if (part.every((t) => !t.trim())) { done.push(...part); continue; }
      const r = await callAudio({ action: 'hinglish', texts: part });
      done.push(...(r.texts as unknown as string[]));
    }
    let k = 0;
    return scenes.map((s) => {
      const title = done[k++];
      const points = pointsOf(s).map(() => done[k++]).join('\n');
      const narration = done[k++];
      return { ...s, title, points, narration, sound: null };
    });
  }

  /** One finished MP4 from these scenes, downloaded as `fileName`. */
  async function buildVideo(list: Scene[], sounds: Sound[], fileName: string) {
    const { view, items, total } = planned(sounds, list);
    const audio = masterAudio(sounds, items, total);
    const abort = new AbortController();
    abortRef.current = abort;
    setBusy('Making the video… keep this page open');
    setProgress(0);
    const result = await renderMp4({ scenes: view, items, total, audio, theme, footer, motion, onProgress: setProgress, signal: abort.signal });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(result.blob);
    link.download = fileName;
    link.click();
    return result;
  }

  /** The owner's own voice for one scene: from a recording or a file. */
  const useOwnVoice = (id: number, blob: Blob) => void work('Reading your recording…', async () => {
    const own = await narrationFromRecording(blob);
    patch(id, { sound: { ...own, key: `own|${Date.now()}` } });
  });

  const addPicture = (id: number, file: File) => void createImageBitmap(file).then(
    (image) => setScenes((all) => all.map((s) => { if (s.id !== id) return s; freeClip(s.clip); return { ...s, image, clip: null }; })),
    () => setProblem('That picture could not be opened.'),
  );
  const addClip = (id: number, file: File) => void work('Reading the video clip…', async () => {
    const clip = await loadClip(file);
    setScenes((all) => all.map((s) => { if (s.id !== id) return s; freeClip(s.clip); return { ...s, clip, image: null }; }));
  });

  async function toggleRecording(id: number) {
    setProblem('');
    if (recordingId === id && recorderRef.current) {
      const blob = await recorderRef.current.stop();
      recorderRef.current = null;
      setRecordingId(null);
      useOwnVoice(id, blob);
      return;
    }
    try {
      recorderRef.current = await startRecording();
      setRecordingId(id);
    } catch (e) { setProblem(e instanceof Error ? e.message : 'The microphone could not be started.'); }
  }

  const preview = () => void work('Getting the voices ready…', async () => {
    const sounds = await voices();
    if (!sounds) return;
    const { view, items, total } = planned(sounds);
    const audio = masterAudio(sounds, items, total);
    const ctx = new AudioContext();
    const source = ctx.createBufferSource();
    source.buffer = audio;
    source.connect(ctx.destination);
    const started = ctx.currentTime + 0.1;
    source.start(started);
    let raf = 0;
    const screen = canvasRef.current?.getContext('2d');
    // the clips play beside the voice, silently; each one starts when its scene starts
    const players = view.map((s) => (s.clip ? Object.assign(document.createElement('video'), { src: s.clip.url, muted: true, loop: true, playsInline: true, preload: 'auto' }) : null));
    let onScreen = -1;
    const stop = () => { cancelAnimationFrame(raf); players.forEach((p) => p?.pause()); try { source.stop(); } catch { /* already stopped */ } void ctx.close(); setPlaying(false); stopRef.current = () => undefined; };
    stopRef.current = stop;
    source.onended = stop;
    setPlaying(true);
    const tick = () => {
      const t = Math.max(0, ctx.currentTime - started);
      const at = sceneAt(items, t);
      if (at !== onScreen) {
        players[onScreen]?.pause();
        void players[at]?.play().catch(() => undefined);
        onScreen = at;
      }
      const player = players[at];
      if (screen) drawFrame(screen, view, items, t, theme, footer, { motion, frame: player && player.readyState >= 2 ? player : null });
      raf = requestAnimationFrame(tick);
    };
    tick();
  });

  const make = () => {
    stopRef.current();
    void work('Getting the voices ready…', async () => {
      const base = (name || 'explainer-video').replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-') || 'explainer-video';
      const both = alsoHinglish && language === 'english';
      // the Hinglish words and voices are made FIRST, so a problem there shows before the long English render starts
      let hiList: Scene[] | null = null;
      let hiSounds: Sound[] | null = null;
      if (both) {
        hiList = await hinglishScenes();
        hiSounds = await voices(hiList, 'hinglish', false, 'Hinglish voice');
        if (!hiSounds) return;
      }
      const sounds = await voices();
      if (!sounds) return;
      const first = await buildVideo(scenes, sounds, `${base}${both ? '-English' : ''}.mp4`);
      let size = first.blob.size;
      let codec = first.audioCodec;
      if (hiList && hiSounds) {
        const second = await buildVideo(hiList, hiSounds, `${base}-Hinglish.mp4`);
        size += second.blob.size;
        if (second.audioCodec !== 'aac') codec = second.audioCodec;
      }
      setNote(`Done. ${both ? 'Two videos (English and Hinglish, ' : 'The video ('}${Math.round(size / 1024 / 1024 * 10) / 10} MB) ${both ? 'are' : 'is'} in your Downloads.${codec !== 'aac' ? ' This browser saved the sound in a format some apps may not play - use Chrome or Edge on Windows for the safest file.' : ''}`);
    });
  };

  if (owner === null) return <p className="p-6 text-sm text-slate-500">Loading…</p>;
  if (!owner) return <p className="p-6 text-sm font-semibold text-slate-600">Video Studio is available to the platform owner only.</p>;

  const move = (i: number, d: number) => setScenes((all) => {
    const j = i + d;
    if (j < 0 || j >= all.length) return all;
    const copy = [...all];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    setSelected(j);
    return copy;
  });
  const current = scenes[Math.min(selected, scenes.length - 1)];

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-3 sm:p-6">
      <SectionHeroBanner title="Video Studio" subtitle="Make an explainer video of 1 to 5 minutes (your pictures or video clips behind, headings and points on screen, an Indian voice reading them), then download it." />
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Works best on a computer with Google Chrome or Microsoft Edge. Keep this page open while the video is being made.</p>
      <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800">This studio makes <b>explainer videos with words and a voice</b>. It does not film or create moving scenes itself (for example "a girl runs and hugs a boy in slow motion") - make such a clip in an AI film tool and put it behind a scene here.</p>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h3 className="font-bold text-slate-900">1. What is the video about?</h3>
        <textarea value={topic} onChange={(e) => setTopic(e.target.value)} rows={2} maxLength={1500} className={INPUT} placeholder="e.g. How to start a cold call and get permission to talk" />
        {looksLikeFilmScene(topic) && (
          <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
            This sounds like a filmed scene (people moving, camera, story). This studio cannot film it - the AI would turn your words into a slide talk about the subject instead. Describe a <b>topic to explain</b> (for example "How to handle the price objection") to get a good video.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Language</span>
            {(['english', 'hinglish'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${language === l ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{l === 'english' ? 'English' : 'Hinglish'}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">Length
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="rounded-lg bg-white px-2 py-1.5 text-sm ring-1 ring-slate-200">
              {[1, 2, 3, 4, 5].map((m) => <option key={m} value={m}>{m} minute{m > 1 ? 's' : ''}</option>)}
            </select>
          </label>
          <button type="button" onClick={plan} disabled={!!busy || !topic.trim()} className={MAIN}>✨ Plan the scenes</button>
        </div>
      </section>

      {scenes.length > 0 && current && (
        <>
          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900">2. Scenes <span className="text-xs font-normal text-slate-500">(about {minutesText} long)</span></h3>
              <button type="button" onClick={() => { setScenes((all) => [...all, newScene()]); setSelected(scenes.length); }} className={SOFT}>+ Add scene</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {scenes.map((s, i) => (
                <button key={s.id} type="button" onClick={() => setSelected(i)}
                  className={`max-w-[10rem] truncate rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === selected ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600'}`}>{i + 1}. {s.title || 'Untitled'}</button>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-500">Heading on the screen
                  <input value={current.title} onChange={(e) => patch(current.id, { title: e.target.value })} maxLength={80} className={`${INPUT} mt-1`} />
                </label>
                <label className="block text-xs font-semibold text-slate-500">Points on the screen <span className="font-normal">(one per line)</span>
                  <textarea value={current.points} onChange={(e) => patch(current.id, { points: e.target.value })} rows={4} className={`${INPUT} mt-1`} />
                </label>
                <label className="block text-xs font-semibold text-slate-500">What the voice says
                  <textarea value={current.narration} onChange={(e) => patch(current.id, { narration: e.target.value })} rows={5} maxLength={900} className={`${INPUT} mt-1`} />
                </label>
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2">
                  <span className="text-xs font-semibold text-indigo-800">{current.sound?.key.startsWith('own|') ? `🎤 Your own voice is used (${Math.round(secondsOf(current.sound))} sec)` : 'Or use your own voice'}</span>
                  <button type="button" onClick={() => void toggleRecording(current.id)} disabled={!!busy || (recordingId !== null && recordingId !== current.id)} className={SOFT}>{recordingId === current.id ? '■ Stop recording' : '🎤 Record'}</button>
                  <label className={`${SOFT} cursor-pointer`}>⬆ Upload recording
                    <input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) useOwnVoice(current.id, f); }} />
                  </label>
                  {current.sound?.key.startsWith('own|') && <button type="button" onClick={() => patch(current.id, { sound: null })} className={SOFT}>Use the AI voice instead</button>}
                </div>
                <div className="space-y-2 rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
                  <p className="text-xs font-semibold text-slate-600">Behind this scene</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className={`${SOFT} cursor-pointer`}>
                      {current.image ? '🖼 Change picture' : '🖼 Add a picture'}
                      <input type="file" accept="image/*" className="hidden" disabled={!!busy} onChange={(e) => {
                        const f = e.target.files?.[0]; e.target.value = '';
                        if (f) addPicture(current.id, f);
                      }} />
                    </label>
                    <label className={`${SOFT} cursor-pointer`}>
                      {current.clip ? '🎞 Change video clip' : '🎞 Add a video clip'}
                      <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" className="hidden" disabled={!!busy} onChange={(e) => {
                        const f = e.target.files?.[0]; e.target.value = '';
                        if (f) addClip(current.id, f);
                      }} />
                    </label>
                    {current.image && <button type="button" onClick={() => patch(current.id, { image: null })} className={SOFT}>Remove picture</button>}
                    {current.clip && <button type="button" disabled={!!busy} onClick={() => { freeClip(current.clip); patch(current.id, { clip: null }); }} className={SOFT}>Remove video clip</button>}
                  </div>
                  {current.image && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500">Picture place</span>
                      {([[true, 'Full screen'], [false, 'Beside the words']] as const).map(([full, label]) => (
                        <button key={label} type="button" aria-pressed={current.fullImage === full} onClick={() => patch(current.id, { fullImage: full })}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${current.fullImage === full ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{label}</button>
                      ))}
                    </div>
                  )}
                  {current.clip && <p className="break-words text-xs text-slate-500">{current.clip.name} · {Math.round(current.clip.duration)} sec. Its own sound is not used, only the voice is heard. A short clip repeats until the voice finishes.</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => move(selected, -1)} className={SOFT} aria-label="Move scene up">↑</button>
                  <button type="button" onClick={() => move(selected, 1)} className={SOFT} aria-label="Move scene down">↓</button>
                  <button type="button" disabled={scenes.length < 2} onClick={() => {
                    if (!window.confirm('Remove this scene?')) return;
                    freeClip(current.clip);
                    setScenes((all) => all.filter((s) => s.id !== current.id));
                    setSelected(Math.max(0, selected - 1));
                  }} className={`${SOFT} text-rose-600`}>Remove scene</button>
                </div>
              </div>

              <div className="space-y-2">
                <canvas ref={canvasRef} width={VIDEO_W} height={VIDEO_H} className="w-full rounded-xl bg-slate-900 shadow ring-1 ring-slate-200" style={{ aspectRatio: `${VIDEO_W} / ${VIDEO_H}` }} />
                <p className="text-xs text-slate-500">This is how the slide will look. Press "Preview with voice" to see it moving.</p>
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h3 className="font-bold text-slate-900">3. Look, voice and make</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-500">Voice
                <select value={voice} onChange={(e) => setVoice(e.target.value)} className={`${INPUT} mt-1`}>{VOICES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
                <VoiceSample key={`${voice}|${language}`} voice={voice} role="narrator" language={language} />
              </label>
              <label className="text-xs font-semibold text-slate-500">Colours
                <select value={themeId} onChange={(e) => setThemeId(e.target.value)} className={`${INPUT} mt-1`}>{VIDEO_THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              </label>
              <label className="text-xs font-semibold text-slate-500">Background <span className="font-normal">(where there is no full picture or clip)</span>
                <select value={motion ? 'moving' : 'plain'} onChange={(e) => setMotion(e.target.value === 'moving')} className={`${INPUT} mt-1`}>
                  <option value="moving">Moving design</option>
                  <option value="plain">Plain colours</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">Small text at the bottom <span className="font-normal">(optional, e.g. your name)</span>
                <input value={footer} onChange={(e) => setFooter(e.target.value)} maxLength={60} className={`${INPUT} mt-1`} />
              </label>
              <label className="text-xs font-semibold text-slate-500">File name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} className={`${INPUT} mt-1`} />
              </label>
            </div>
            {language === 'english' && (
              <label className="flex items-start gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                <input type="checkbox" className="mt-1" checked={alsoHinglish} onChange={(e) => setAlsoHinglish(e.target.checked)} />
                <span><b>Also make the Hinglish video</b> - the same scenes, pictures and clips, with the words and the voice in Hinglish, as a second file ({name || 'name'}-Hinglish.mp4). Nothing to plan or record again. A scene with your own voice uses the AI voice in the Hinglish copy.</span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {playing
                ? <button type="button" onClick={() => stopRef.current()} className={MAIN}>■ Stop preview</button>
                : <button type="button" onClick={preview} disabled={!!busy} className={SOFT}>▶ Preview with voice</button>}
              <button type="button" onClick={make} disabled={!!busy} className={`${BTN} bg-emerald-600 text-white hover:bg-emerald-500`}>🎬 Make video and download</button>
              {progress !== null && <button type="button" onClick={() => abortRef.current?.abort()} className={SOFT}>Cancel</button>}
            </div>
          </section>
        </>
      )}

      {busy && (
        <div className="space-y-1">
          <p className="text-sm font-semibold text-indigo-700">{busy}</p>
          {progress !== null && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-indigo-600" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
        </div>
      )}
      {problem && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{problem}</p>}
      {note && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">{note}</p>}
    </div>
  );
}
