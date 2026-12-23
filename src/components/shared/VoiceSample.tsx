// "Hear" button beside a voice choice: plays a few seconds of that voice so it can be judged before the whole audio is made.
// (The parent gives it a key of voice + language, so choosing another voice starts it fresh.)
// A sample is made once per voice and language and kept until the page is closed, so listening again costs nothing.

import { useEffect, useRef, useState } from 'react';
import { callAudio } from '../../services/callAudio';
import { joinedSoundFile } from '../../utils/phoneAudio';

const cache = new Map<string, string>();
let stopOther: (() => void) | null = null; // only one sample plays at a time

// plain, neutral lines: they only show how the voice sounds
const LINES = {
  english: { caller: "Good morning! I am calling to help you find the right home. Is this a good time to talk for two minutes?", client: "Hmm... yes, tell me. I am a little busy right now, but go ahead.", family: "Listen, ask them one thing. How far is the school from there? We have to think about the children also.", narrator: "Welcome. In this lesson, we will go through the main points one by one, calmly and clearly." },
  hinglish: { caller: "Namaste! Main aapko sahi ghar dhoondhne mein madad karne ke liye call kar raha hoon. Kya abhi do minute baat kar sakte hain?", client: "Hmm... haan, boliye. Main thoda busy hoon, lekin aap bataiye.", family: "Suniye, inse ek baat poochiye na. Wahan se school kitni door hai? Bachchon ka bhi toh sochna hai.", narrator: "Namaste. Is lesson mein hum main points ek-ek karke aaram se samjhenge." },
};

export default function VoiceSample({ voice, role, language }: { voice: string; role: 'caller' | 'client' | 'family' | 'narrator'; language: 'english' | 'hinglish' }) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [problem, setProblem] = useState('');
  const player = useRef<HTMLAudioElement | null>(null);

  const stop = () => { player.current?.pause(); player.current = null; setState('idle'); };
  useEffect(() => () => { player.current?.pause(); if (stopOther === stop) stopOther = null; }, []);

  async function hear() {
    if (state === 'playing') { stop(); return; }
    if (state === 'loading') return;
    setProblem('');
    const key = `${voice}|${role}|${language}`;
    try {
      let url = cache.get(key);
      if (!url) {
        setState('loading');
        const text = LINES[language][role];
        const r = await callAudio({
          action: 'speech', language,
          script: role === 'narrator' ? text : `${role === 'client' ? 'Client' : role === 'family' ? 'Family' : 'Caller'}: ${text}`,
          callerVoice: voice, clientVoice: voice, familyVoice: voice, narrator: role === 'narrator',
        });
        url = URL.createObjectURL(joinedSoundFile([{ audio: r.audio, mime: r.mime }], 'voice-sample'));
        cache.set(key, url);
      }
      stopOther?.();
      stopOther = stop;
      const audio = new Audio(url);
      audio.onended = () => { player.current = null; setState('idle'); };
      player.current = audio;
      setState('playing');
      await audio.play();
    } catch (e) {
      setState('idle');
      setProblem(e instanceof Error ? e.message : 'The sample could not be played.');
    }
  }

  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <button type="button" onClick={(e) => { e.preventDefault(); void hear(); }} disabled={state === 'loading'}
        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60">
        {state === 'loading' ? 'Getting sample…' : state === 'playing' ? '■ Stop' : '▶ Hear this voice'}
      </button>
      {problem && <span className="text-[11px] font-normal text-red-600">{problem}</span>}
    </span>
  );
}
