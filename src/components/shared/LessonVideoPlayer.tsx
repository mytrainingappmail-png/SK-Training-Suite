// "🎬 Watch as video": the employee turns the lesson they are reading into a slide-and-voice video on their own screen, in
// English or Hinglish. Nothing is stored or uploaded: slides are cut from the lesson's own words and the voice is the
// device's own Indian voice (same as "Listen"). Hinglish uses the same free translation as "Read in Hinglish".

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeHtml } from '../../utils/sanitizeHtml';
import { htmlToSlides, spokenText, type PointKind, type Slide } from '../../utils/lessonSlides';
import { pickIndianVoice, speechLanguage, splitForSpeech } from '../../utils/readAloud';
import { isTranslationAvailable, translateToHinglish, useContentLang } from '../../services/translate/hinglishService';
import { stopListening } from './ListenButton';

type Lang = 'en' | 'hinglish';

const KIND_LOOK: Record<PointKind, { label: string; chip: string; bar: string }> = {
  text: { label: '', chip: '', bar: 'border-l-white/20' },
  bullet: { label: '', chip: '', bar: 'border-l-amber-300' },
  step: { label: '', chip: '', bar: 'border-l-amber-300' },
  tip: { label: '💡 Tip', chip: 'bg-emerald-400/20 text-emerald-200', bar: 'border-l-emerald-400' },
  important: { label: '❗ Important', chip: 'bg-rose-400/20 text-rose-200', bar: 'border-l-rose-400' },
  remember: { label: '📌 Remember', chip: 'bg-amber-400/20 text-amber-200', bar: 'border-l-amber-400' },
  example: { label: '📝 Example', chip: 'bg-sky-400/20 text-sky-200', bar: 'border-l-sky-400' },
  key: { label: '🔑 Key point', chip: 'bg-yellow-300/20 text-yellow-100', bar: 'border-l-yellow-300' },
  goal: { label: '🎯 Goal', chip: 'bg-indigo-400/25 text-indigo-100', bar: 'border-l-indigo-300' },
  fact: { label: '✨ Did you know?', chip: 'bg-teal-400/20 text-teal-100', bar: 'border-l-teal-300' },
  quote: { label: '💬 Quote', chip: 'bg-violet-400/25 text-violet-100', bar: 'border-l-violet-300' },
};

const SPEEDS = [0.85, 1, 1.2];
const PILL = 'rounded-full px-3 py-1 text-xs font-semibold transition';

export default function LessonVideoPlayer({ html, title, onClose }: { html: string; title: string; onClose: () => void }) {
  const preferred = useContentLang();
  const [canHinglish, setCanHinglish] = useState(false);
  const [lang, setLang] = useState<Lang>('en');
  const [slides, setSlides] = useState<Slide[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idx, setIdx] = useState(0);
  const [pt, setPt] = useState(-1); // -1: the slide title is being read
  const [playing, setPlaying] = useState(true);
  const [done, setDone] = useState(false);
  const [rate, setRate] = useState(1);
  const [note, setNote] = useState('');
  const run = useRef(0);
  const current = useRef<HTMLDivElement | null>(null);

  useEffect(() => { stopListening(); }, []);

  useEffect(() => {
    let off = false;
    void isTranslationAvailable().then((ok) => { if (!off) { setCanHinglish(ok); if (ok && preferred === 'hinglish') setLang('hinglish'); } });
    return () => { off = true; };
    // only the first answer matters: after that the pills decide
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the slides for the chosen language
  useEffect(() => {
    let off = false;
    const safe = sanitizeHtml(html);
    const start = (list: Slide[]) => { setSlides(list); setIdx(0); setPt(-1); setDone(false); setPlaying(true); };
    setError('');
    if (lang === 'en') { start(htmlToSlides(safe, title)); return undefined; }
    setBusy(true);
    setSlides([]);
    translateToHinglish(safe)
      .then((out) => { if (!off) start(htmlToSlides(sanitizeHtml(out), title)); })
      .catch((e: unknown) => {
        if (off) return;
        setError(e instanceof Error ? e.message : 'The Hinglish version is not available right now.');
        setLang('en');
      })
      .finally(() => { if (!off) setBusy(false); });
    return () => { off = true; };
  }, [lang, html, title]);

  // the voice: reads the title, then each point, then moves on by itself
  useEffect(() => {
    const slide = slides[idx];
    if (!slide || !playing || typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
    const token = ++run.current;
    const synth = window.speechSynthesis;
    synth.cancel();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const text = pt < 0 ? slide.title : spokenText(slide.points[pt], lang === 'en');

    const next = () => {
      if (token !== run.current) return;
      if (pt + 1 < slide.points.length) setPt(pt + 1);
      else if (idx + 1 < slides.length) timer = setTimeout(() => { if (token === run.current) { setIdx(idx + 1); setPt(-1); } }, 900);
      else { setPlaying(false); setDone(true); }
    };
    const pieces = splitForSpeech(text);
    const speak = (i: number) => {
      if (token !== run.current) return;
      if (i >= pieces.length) { next(); return; }
      const u = new SpeechSynthesisUtterance(pieces[i]);
      const wanted = speechLanguage(pieces[i]);
      const voice = pickIndianVoice(synth.getVoices(), wanted);
      u.lang = voice?.lang ?? wanted;
      if (voice) u.voice = voice;
      u.rate = 0.95 * rate;
      u.onend = () => speak(i + 1);
      u.onerror = () => { if (token === run.current) { setPlaying(false); setNote('This device could not read it aloud. You can still use the arrows.'); } };
      synth.speak(u);
    };
    setNote('');
    if (pieces.length === 0) next(); else speak(0);
    return () => { run.current += 1; if (timer) clearTimeout(timer); synth.cancel(); };
  }, [slides, idx, pt, playing, rate, lang]);

  useEffect(() => { current.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [idx, pt]);

  const slide = slides[idx];
  const go = (to: number) => { setIdx(Math.max(0, Math.min(slides.length - 1, to))); setPt(-1); setDone(false); };
  const toggle = () => {
    if (done) { go(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  };

  const english = lang === 'en';
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex flex-col bg-gradient-to-br from-[#0B1B3A] via-[#12295a] to-[#1b3a78] text-white" role="dialog" aria-label="Lesson video">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2.5 sm:px-5">
        <p className="mr-auto min-w-0 truncate text-sm font-bold tracking-wide text-amber-300">🎬 {title}</p>
        {canHinglish && (
          <div className="flex gap-1 rounded-full bg-white/10 p-0.5">
            <button type="button" onClick={() => setLang('en')} className={`${PILL} ${english ? 'bg-amber-300 text-slate-900' : 'text-white/80 hover:text-white'}`}>English</button>
            <button type="button" onClick={() => setLang('hinglish')} className={`${PILL} ${!english ? 'bg-amber-300 text-slate-900' : 'text-white/80 hover:text-white'}`}>Hinglish</button>
          </div>
        )}
        <button type="button" onClick={onClose} aria-label="Close video" className="rounded-full bg-white/10 px-3 py-1 text-sm font-bold hover:bg-white/20">✕ Close</button>
      </div>

      <div className="h-1 bg-white/10"><div className="h-full bg-amber-300 transition-all duration-500" style={{ width: slides.length ? `${((idx + (pt < 0 ? 0 : (pt + 1) / (slide?.points.length || 1))) / slides.length) * 100}%` : '0%' }} /></div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-10 sm:py-8">
        <div className="mx-auto max-w-3xl">
          {busy && <p className="py-16 text-center text-base font-semibold text-amber-200">Making the Hinglish version… please wait</p>}
          {error && <p className="mb-3 rounded-lg bg-rose-500/20 px-3 py-2 text-sm font-semibold text-rose-100">{error} Showing English.</p>}
          {!busy && slides.length === 0 && <p className="py-16 text-center text-base text-white/80">There is not enough written text here to make a video.</p>}
          {slide && (
            <div key={`${idx}-${lang}`}>
              <p className="text-xs font-semibold uppercase tracking-widest text-white/50">Slide {idx + 1} of {slides.length}</p>
              <h2 className={`mt-1 text-2xl font-extrabold leading-tight sm:text-4xl ${pt < 0 && playing ? 'text-amber-200' : 'text-white'}`}>{slide.title}</h2>
              <div className="mt-2 h-1 w-16 rounded-full bg-amber-300" />
              {slide.image && <img src={slide.image} alt="" className="mt-4 max-h-52 w-full rounded-2xl bg-white/5 object-contain sm:max-h-72" />}
              <div className="mt-5 space-y-3">
                {slide.points.map((p, i) => {
                  const look = KIND_LOOK[p.kind];
                  const active = i === pt;
                  const spoken = i < pt || (done && i <= pt);
                  return (
                    <div
                      key={i}
                      ref={active ? current : undefined}
                      className={`flex gap-3 rounded-2xl border-l-4 px-4 py-3 text-base leading-relaxed transition-all duration-300 sm:text-xl ${look.bar} ${active ? 'scale-[1.01] bg-white/20 shadow-lg ring-2 ring-amber-300' : 'bg-white/10'} ${i > pt && !active ? 'opacity-50' : spoken ? 'opacity-90' : ''}`}
                    >
                      {p.kind === 'step' && <span className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-amber-300 text-sm font-extrabold text-slate-900">{p.n}</span>}
                      {p.kind === 'bullet' && <span className="mt-2.5 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-amber-300" />}
                      <div className="min-w-0">
                        {look.label && <span className={`mb-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${look.chip}`}>{look.label}</span>}
                        <p className="break-words">{p.text}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              {done && (
                <div className="mt-6 rounded-2xl bg-amber-300/15 px-4 py-4 text-center">
                  <p className="text-lg font-bold text-amber-200">🎉 That is the end of this video</p>
                  <button type="button" onClick={toggle} className="mt-2 rounded-full bg-amber-300 px-4 py-1.5 text-sm font-bold text-slate-900">↺ Watch again</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-3 py-3 sm:gap-3">
        <button type="button" onClick={() => go(idx - 1)} disabled={!slide || idx === 0} aria-label="Previous slide" className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold disabled:opacity-30">⏮ Back</button>
        <button type="button" onClick={toggle} disabled={!slide} className="min-w-[7.5rem] rounded-full bg-amber-300 px-5 py-2 text-sm font-extrabold text-slate-900 disabled:opacity-40">
          {done ? '↺ Replay' : playing ? '⏸ Pause' : '▶ Play'}
        </button>
        <button type="button" onClick={() => go(idx + 1)} disabled={!slide || idx >= slides.length - 1} aria-label="Next slide" className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold disabled:opacity-30">Next ⏭</button>
        <div className="flex items-center gap-1 rounded-full bg-white/10 p-0.5" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} type="button" onClick={() => setRate(s)} className={`${PILL} ${rate === s ? 'bg-white text-slate-900' : 'text-white/80'}`}>{s === 1 ? '1×' : `${s}×`}</button>
          ))}
        </div>
        {note && <p className="w-full text-center text-xs text-amber-200">{note}</p>}
        {!note && <p className="w-full text-center text-[11px] text-white/40">The voice is your device’s own voice. Slides are made from this lesson’s text.</p>}
      </div>
    </div>,
    document.body,
  );
}
