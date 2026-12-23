// The "Audio" window of the editor (platform owner): describe a call -> the AI writes the script -> correct it ->
// make it into sound with Indian voices -> it is added to the page. Own recordings can be uploaded instead.

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { callAudio } from '../../services/callAudio';
import VoiceSample from './VoiceSample';
import { uploadAudio } from '../../services/contentEditor/contentEditorService';
import { joinedSoundFile } from '../../utils/phoneAudio';
import { VOICES } from '../../utils/voices';
import { HINGLISH_BATCH, MAX_SCRIPT_CHARS, batchesOf, normalizeSpeakers, splitForSpeech } from '../../utils/longScript';

const INPUT = 'w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40';

export { callAudio };

export default function AudioStudio({ onAdd, onClose }: {
  onAdd: (audio: { src: string; hiSrc?: string; title: string; script: string }) => void;
  onClose: () => void;
}) {
  const [language, setLanguage] = useState<'english' | 'hinglish'>('english');
  const [prompt, setPrompt] = useState('');
  const [script, setScript] = useState('');
  const [title, setTitle] = useState('');
  const [callerVoice, setCallerVoice] = useState('Kore');
  const [clientVoice, setClientVoice] = useState('Charon');
  const [alsoHinglish, setAlsoHinglish] = useState(true);
  const [sound, setSound] = useState<{ file: File; preview: string; hi?: { file: File; preview: string } } | null>(null);
  const [showScript, setShowScript] = useState(true);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');

  async function work(label: string, job: () => Promise<void>) {
    setBusy(label);
    setProblem('');
    try { await job(); } catch (e) { setProblem(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); }
    setBusy('');
  }

  const writeScript = () => work('Writing…', async () => {
    const r = await callAudio({ action: 'script', prompt, language });
    setScript(r.script);
    setSound(null);
    if (!title) setTitle(prompt.trim().slice(0, 60));
  });

  /** One sound from a script of any length: spoken in parts, joined. */
  async function speakScript(text: string, lang: 'english' | 'hinglish', name: string, label: string): Promise<File> {
    const pieces = splitForSpeech(text);
    const sounds: { audio: string; mime: string }[] = [];
    for (let i = 0; i < pieces.length; i += 1) {
      setBusy(pieces.length > 1 ? `${label} - part ${i + 1} of ${pieces.length}… (about a minute each)` : `${label}… (up to a minute)`);
      const r = await callAudio({ action: 'speech', script: pieces[i], language: lang, callerVoice, clientVoice });
      sounds.push({ audio: r.audio, mime: r.mime });
    }
    return joinedSoundFile(sounds, name);
  }

  const makeAudio = () => work('Making audio… (up to a minute)', async () => {
    // "Customer:", "Agent:" ... become Caller / Client, so the name is never read out loud
    const clean = normalizeSpeakers(script);
    const file = await speakScript(clean, language, `call-${Date.now()}`, 'Making audio');
    const english = { file, preview: URL.createObjectURL(file) };
    setSound(english);
    if (alsoHinglish && language === 'english') await addHinglish(english, clean);
  });

  /** The same call again in Hinglish, made from this script - nothing to record or write twice. */
  async function addHinglish(english: { file: File; preview: string }, clean: string) {
    setBusy('Making the Hinglish words…');
    const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(caller|client)\s*:\s*(.*)$/i);
      return m ? { who: m[1].toLowerCase() === 'client' ? 'Client' : 'Caller', text: m[2] } : { who: '', text: l };
    });
    const converted: string[] = lines.map((l) => l.text);
    const groups = batchesOf(lines.map((l) => l.text), HINGLISH_BATCH);
    for (const [n, group] of groups.entries()) {
      if (groups.length > 1) setBusy(`Making the Hinglish words - part ${n + 1} of ${groups.length}…`);
      const h = await callAudio({ action: 'hinglish', texts: group.map((i) => lines[i].text) });
      (h.texts as unknown as string[]).forEach((t, k) => { converted[group[k]] = t; });
    }
    const spoken = converted.map((t, i) => (lines[i].who ? `${lines[i].who}: ${t}` : t)).join('\n');
    const hiFile = await speakScript(spoken, 'hinglish', `call-hinglish-${Date.now()}`, 'Making the Hinglish version');
    setSound({ ...english, hi: { file: hiFile, preview: URL.createObjectURL(hiFile) } });
  }

  // after a failed Hinglish step the English audio is kept: only the Hinglish one is made again
  const retryHinglish = () => work('Making the Hinglish words…', async () => {
    if (sound) await addHinglish(sound, normalizeSpeakers(script));
  });

  const add = (file: File, withScript: boolean, hiFile?: File) => work('Saving…', async () => {
    const up = await uploadAudio(file);
    const hiUp = hiFile ? await uploadAudio(hiFile) : null;
    onAdd({ src: up.url, hiSrc: hiUp?.url, title: title.trim() || 'Call practice', script: withScript ? script : '' });
  });

  const chip = (on: boolean) => `rounded-lg border px-3 py-1.5 text-xs font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`;
  const main = 'rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50';

  // on the page itself, so a form or pop-up around the editor cannot cut it off
  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-3 sm:p-6">
      <div role="dialog" aria-label="Audio" className="w-full max-w-xl space-y-4 rounded-2xl bg-slate-50 p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">🔊 Add audio</h3>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-200">Close</button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Language</span>
          {(['english', 'hinglish'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)} className={chip(language === l)}>{l === 'english' ? 'English' : 'Hinglish'}</button>
          ))}
        </div>

        <label className="block text-xs font-semibold text-slate-500">1. What is the call about?
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} maxLength={1500} className={`${INPUT} mt-1`} placeholder="e.g. First call to a new enquiry for a 2 BHK, fix a site visit" />
        </label>
        <button type="button" onClick={() => void writeScript()} disabled={!!busy || !prompt.trim()} className={main}>✨ Write script</button>

        <label className="block text-xs font-semibold text-slate-500">2. Script <span className="font-normal">(correct it, or type your own - lines starting “Caller:” and “Client:”; “Agent:” and “Customer:” also work)</span>
          <textarea value={script} onChange={(e) => { setScript(e.target.value); setSound(null); }} rows={8} maxLength={MAX_SCRIPT_CHARS} className={`${INPUT} mt-1`} placeholder={'Caller: Good morning…\nClient: Yes, speaking.'} />
          <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{script.length} / {MAX_SCRIPT_CHARS} letters - a long script is spoken in parts and joined into one audio (about a minute of waiting per part).</span>
        </label>

        {language === 'english' && (
          <label className="flex items-start gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
            <input type="checkbox" className="mt-1" checked={alsoHinglish} onChange={(e) => { setAlsoHinglish(e.target.checked); setSound(null); }} />
            <span><b>Also make the Hinglish version</b> - trainees get an English | Hinglish switch on the player. Same voices; nothing to write or record twice.</span>
          </label>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {([['Caller voice', callerVoice, setCallerVoice], ['Client voice', clientVoice, setClientVoice]] as const).map(([label, value, set]) => (
            <label key={label} className="text-xs font-semibold text-slate-500">{label}
              <select value={value} onChange={(e) => { set(e.target.value); setSound(null); }} className={`${INPUT} mt-1`}>
                {VOICES.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select>
              <VoiceSample key={`${value}|${language}`} voice={value} role={label === 'Caller voice' ? 'caller' : 'client'} language={language} />
            </label>
          ))}
        </div>
        <button type="button" onClick={() => void makeAudio()} disabled={!!busy || !script.trim()} className={main}>🎙 Make audio</button>

        <label className="block text-xs font-semibold text-slate-500">Name shown on the player
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={`${INPUT} mt-1`} placeholder="e.g. First call - site visit" />
        </label>

        {sound && (
          <div className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-slate-200">
            <p className="text-xs font-semibold text-slate-500">English</p>
            <audio controls src={sound.preview} className="w-full" />
            {sound.hi && <><p className="text-xs font-semibold text-slate-500">Hinglish</p><audio controls src={sound.hi.preview} className="w-full" /></>}
            {!sound.hi && !busy && alsoHinglish && language === 'english' && (
              <button type="button" onClick={() => void retryHinglish()} className="block rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100">↻ Make the Hinglish version</button>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showScript} onChange={(e) => setShowScript(e.target.checked)} /> Also show the script below the audio
            </label>
            <button type="button" onClick={() => void add(sound.file, showScript, sound.hi?.file)} disabled={!!busy} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">✓ Add to the page</button>
          </div>
        )}

        <div className="border-t border-slate-200 pt-3">
          <label className={`inline-block cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            ⬆ Upload my own recording
            <input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f, false); }} />
          </label>
        </div>

        {busy && <p className="text-sm font-semibold text-indigo-700">{busy}</p>}
        {problem && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{problem}</p>}
      </div>
    </div>,
    document.body,
  );
}
