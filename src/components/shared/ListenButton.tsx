// "🔊 Listen" for a reading text: plays it with an Indian voice from the person's own device. Pause keeps the place, Stop
// starts over. Only one text plays at a time, and leaving the page stops it.

import { useEffect, useRef, useState } from 'react';
import { pickIndianVoice, speechLanguage, speechSupported, splitForSpeech } from '../../utils/readAloud';

// whoever is playing right now, so that starting another text switches the first button back
let stopCurrent: (() => void) | null = null;

/** Stops whatever text is being read right now (used when the lesson video starts). */
export function stopListening(): void { if (stopCurrent) stopCurrent(); else if (speechSupported()) window.speechSynthesis.cancel(); }

const BTN = 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95';

export default function ListenButton({ getText, resetKey }: { getText: () => string; /** when this changes (other text / language) playing stops */ resetKey: string }) {
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [note, setNote] = useState('');
  const pieces = useRef<string[]>([]);
  const at = useRef(0);
  // every start / pause / stop gets a new number, so late events from an older run are ignored
  const run = useRef(0);
  const mine = useRef<() => void>(() => {});

  function halt(next: 'idle' | 'paused') {
    run.current += 1;
    window.speechSynthesis.cancel();
    if (next === 'idle') { at.current = 0; if (stopCurrent === mine.current) stopCurrent = null; }
    setState(next);
  }

  // forget the old text when it changes or the screen is left
  useEffect(() => {
    if (!speechSupported()) return undefined;
    window.speechSynthesis.getVoices(); // some browsers load the voices only after the first ask
    return () => {
      if (stopCurrent === mine.current) { stopCurrent = null; window.speechSynthesis.cancel(); }
      run.current += 1;
      at.current = 0;
      pieces.current = [];
      setState('idle');
    };
  }, [resetKey]);

  if (!speechSupported()) return null;

  function speakFrom(token: number) {
    if (token !== run.current) return;
    const piece = pieces.current[at.current];
    if (piece === undefined) { halt('idle'); return; }
    const utter = new SpeechSynthesisUtterance(piece);
    const lang = speechLanguage(piece);
    const voice = pickIndianVoice(window.speechSynthesis.getVoices(), lang);
    utter.lang = voice?.lang ?? lang;
    if (voice) utter.voice = voice;
    utter.rate = 0.95;
    utter.onend = () => { if (token === run.current) { at.current += 1; speakFrom(token); } };
    utter.onerror = () => { if (token === run.current) { halt('idle'); setNote('This device could not read it aloud.'); } };
    window.speechSynthesis.speak(utter);
  }

  function play() {
    if (stopCurrent && stopCurrent !== mine.current) stopCurrent();
    window.speechSynthesis.cancel();
    if (state !== 'paused') { pieces.current = splitForSpeech(getText()); at.current = 0; }
    if (pieces.current.length === 0) return;
    const voices = window.speechSynthesis.getVoices();
    setNote(voices.length > 0 && !pickIndianVoice(voices, speechLanguage(pieces.current.join(' '))) ? 'This device has no Indian voice, so its normal voice is used.' : '');
    mine.current = () => halt('paused');
    stopCurrent = mine.current;
    run.current += 1;
    setState('playing');
    speakFrom(run.current);
  }

  return (
    <>
      {state === 'playing' ? (
        <button type="button" onClick={() => halt('paused')} className={`${BTN} border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100`}>⏸ Pause</button>
      ) : (
        <button type="button" onClick={play} className={`${BTN} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}>
          {state === 'paused' ? '▶ Resume' : '🔊 Listen'}
        </button>
      )}
      {state !== 'idle' && (
        <button type="button" onClick={() => halt('idle')} className={`${BTN} border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}>⏹ Stop</button>
      )}
      {note && <span className="text-[11px] text-slate-500">{note}</span>}
    </>
  );
}
