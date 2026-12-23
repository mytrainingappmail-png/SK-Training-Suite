// The "Audio" window of the editor (platform owner): describe a call -> the AI writes the script -> correct it ->
// make it into sound with Indian voices -> it is added to the page. Own recordings can be uploaded instead.

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { callAudio } from '../../services/callAudio';
import VoiceSample from './VoiceSample';
import { uploadAudio } from '../../services/contentEditor/contentEditorService';
import { joinedSoundFile } from '../../utils/phoneAudio';
import { VOICES } from '../../utils/voices';
import { HINGLISH_BATCH, MAX_SCRIPT_CHARS, batchesOf, genderOfName, readScript, splitForSpeech } from '../../utils/longScript';

const INPUT = 'w-full rounded-lg bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-400/40';

export { callAudio };

/** A third person in the call: [id, name shown, voice suggested]. */
const THIRD_PEOPLE = [['wife', 'Wife', 'Sulafat'], ['husband', 'Husband', 'Orus'], ['family', 'Family member', 'Aoede']] as const;
type Sound = { audio: string; mime: string };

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
  const [third, setThird] = useState('');
  const [familyVoice, setFamilyVoice] = useState('Sulafat');
  // parts of an audio that did not get finished: kept, so trying again does not use the voice limit for them twice
  const madeParts = useRef(new Map<string, Sound>());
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

  // names become Caller / Client / Family; headings, notes and "(smiling)" from a pasted chat answer are left out
  const read = readScript(script);
  const clean = read.spoken;
  const hasThird = !!third || /^family\s*:/im.test(clean);
  // the people as the script names them: "Husband" must get a man's voice and "Wife" a woman's
  const people = { Caller: read.people.Caller?.[0], Client: read.people.Client?.[0], Family: read.people.Family?.[0] };
  const clientGender = genderOfName(people.Client ?? '');
  const familyGender = genderOfName(people.Family ?? '') || genderOfName(third);
  const shared = Object.values(read.people).filter((names) => names.length > 1);
  const voicesOf = (gender: string) => VOICES.filter(([, name]) => !gender || name.startsWith(gender));
  const fit = (voice: string, gender: string, man: string, woman: string) =>
    voicesOf(gender).some(([v]) => v === voice) ? voice : gender === 'Man' ? man : woman;
  const clientSpeaks = fit(clientVoice, clientGender, 'Charon', 'Gacrux');
  const familySpeaks = fit(familyVoice, familyGender, 'Orus', 'Sulafat');
  const callerName = people.Caller ?? 'Caller';
  const clientName = people.Client ?? 'Client';
  const familyName = people.Family && people.Family !== 'Family' ? people.Family : THIRD_PEOPLE.find(([id]) => id === third)?.[1] ?? 'Family member';
  const partCount = script.trim() ? splitForSpeech(clean).length : 0;

  const writeScript = () => work('Writing…', async () => {
    const r = await callAudio({ action: 'script', prompt, language, third });
    setScript(r.script);
    setSound(null);
    if (!title) setTitle(prompt.trim().slice(0, 60));
  });

  /** One sound from a script of any length: spoken in parts, joined. */
  async function speakScript(text: string, lang: 'english' | 'hinglish', name: string, label: string): Promise<File> {
    const pieces = splitForSpeech(text);
    const sounds: Sound[] = [];
    const keys = pieces.map((piece) => JSON.stringify([lang, callerVoice, clientSpeaks, familySpeaks, piece]));
    for (let i = 0; i < pieces.length; i += 1) {
      setBusy(pieces.length > 1 ? `${label} - part ${i + 1} of ${pieces.length}… (about a minute each)` : `${label}… (up to a minute)`);
      let made = madeParts.current.get(keys[i]);
      if (!made) {
        try {
          const r = await callAudio({ action: 'speech', script: pieces[i], language: lang, callerVoice, clientVoice: clientSpeaks, familyVoice: familySpeaks });
          made = { audio: r.audio, mime: r.mime };
        } catch (e) {
          const why = e instanceof Error ? e.message : 'Something went wrong.';
          throw new Error(i > 0 ? `${why} Parts 1 to ${i} are kept - press the button again to carry on from part ${i + 1}.` : why);
        }
        madeParts.current.set(keys[i], made);
      }
      sounds.push(made);
    }
    // all made: the next press gives a fresh take
    keys.forEach((k) => madeParts.current.delete(k));
    return joinedSoundFile(sounds, name);
  }

  const makeAudio = () => work('Making audio… (up to a minute)', async () => {
    const file = await speakScript(clean, language, `call-${Date.now()}`, 'Making audio');
    const english = { file, preview: URL.createObjectURL(file) };
    setSound(english);
    if (alsoHinglish && language === 'english') await addHinglish(english, clean);
  });

  /** Man or woman, from the voice chosen for that person - Hindi verbs differ ("sochta hoon" / "sochti hoon"). */
  function genderOf(who: string): string {
    const voice = who === 'Caller' ? callerVoice : who === 'Client' ? clientSpeaks : who === 'Family' ? familySpeaks : '';
    const name = VOICES.find(([v]) => v === voice)?.[1] ?? '';
    return name.startsWith('Woman') ? 'woman' : name.startsWith('Man') ? 'man' : '';
  }

  /** The same call again in Hinglish, made from this script - nothing to record or write twice. */
  async function addHinglish(english: { file: File; preview: string }, clean: string) {
    setBusy('Making the Hinglish words…');
    const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(caller|client|family)\s*:\s*(.*)$/i);
      return m ? { who: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), text: m[2] } : { who: '', text: l };
    });
    const converted: string[] = lines.map((l) => l.text);
    const groups = batchesOf(lines.map((l) => l.text), HINGLISH_BATCH);
    for (const [n, group] of groups.entries()) {
      if (groups.length > 1) setBusy(`Making the Hinglish words - part ${n + 1} of ${groups.length}…`);
      const h = await callAudio({ action: 'hinglish', texts: group.map((i) => lines[i].text), who: group.map((i) => genderOf(lines[i].who)) });
      (h.texts as unknown as string[]).forEach((t, k) => { converted[group[k]] = t; });
    }
    const spoken = converted.map((t, i) => (lines[i].who ? `${lines[i].who}: ${t}` : t)).join('\n');
    const hiFile = await speakScript(spoken, 'hinglish', `call-hinglish-${Date.now()}`, 'Making the Hinglish version');
    setSound({ ...english, hi: { file: hiFile, preview: URL.createObjectURL(hiFile) } });
  }

  // after a failed Hinglish step the English audio is kept: only the Hinglish one is made again
  const retryHinglish = () => work('Making the Hinglish words…', async () => {
    if (sound) await addHinglish(sound, clean);
  });

  const add = (file: File, withScript: boolean, hiFile?: File) => work('Saving…', async () => {
    const up = await uploadAudio(file);
    const hiUp = hiFile ? await uploadAudio(hiFile) : null;
    onAdd({ src: up.url, hiSrc: hiUp?.url, title: title.trim() || 'Call practice', script: withScript ? read.shown : '' });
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

        <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">Third person in the call
          <select value={third} onChange={(e) => { setThird(e.target.value); const v = THIRD_PEOPLE.find(([id]) => id === e.target.value)?.[2]; if (v) setFamilyVoice(v); setSound(null); }} className={`${INPUT} !w-auto`}>
            <option value="">No third person</option>
            {THIRD_PEOPLE.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-500">1. What is the call about?
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} maxLength={1500} className={`${INPUT} mt-1`} placeholder="e.g. First call to a new enquiry for a 2 BHK, fix a site visit" />
        </label>
        <button type="button" onClick={() => void writeScript()} disabled={!!busy || !prompt.trim()} className={main}>✨ Write script</button>

        <label className="block text-xs font-semibold text-slate-500">2. Script <span className="font-normal">(paste your own from ChatGPT or anywhere, or correct the one written above - each line starts with who is speaking, like “Salesperson:”, “Husband:”, “Wife:”)</span>
          <textarea value={script} onChange={(e) => { setScript(e.target.value); setSound(null); }} rows={8} maxLength={MAX_SCRIPT_CHARS} className={`${INPUT} mt-1`} placeholder={'Salesperson: Good morning…\nClient: Yes, speaking.'} />
          <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{script.length} / {MAX_SCRIPT_CHARS} letters - a long script is spoken in parts and joined into one audio (about a minute of waiting per part).</span>
        </label>

        {(Object.keys(read.people).length > 0 || read.skipped.length > 0) && (
          <div className="space-y-1 rounded-xl bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
            <p><b>Speaking in this script:</b> {Object.values(read.people).flat().join(', ')}</p>
            {shared.map((names) => <p key={names[0]} className="text-amber-700">Only three voices are possible: {names.join(' and ')} will sound the same.</p>)}
            {read.skipped.length > 0 && <p className="break-words text-slate-500"><b>Not spoken (headings and notes):</b> {read.skipped.join(' · ')}</p>}
          </div>
        )}

        {language === 'english' && (
          <label className="flex items-start gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
            <input type="checkbox" className="mt-1" checked={alsoHinglish} onChange={(e) => { setAlsoHinglish(e.target.checked); setSound(null); }} />
            <span><b>Also make the Hinglish version</b> - trainees get an English | Hinglish switch on the player. Same voices; nothing to write or record twice.</span>
          </label>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {([[`${callerName} voice`, callerVoice, setCallerVoice, 'caller', ''], [`${clientName} voice`, clientSpeaks, setClientVoice, 'client', clientGender], ...(hasThird ? [[`${familyName} voice`, familySpeaks, setFamilyVoice, 'family', familyGender] as const] : [])] as const).map(([label, value, set, role, gender]) => (
            <label key={role} className="text-xs font-semibold text-slate-500">{label}
              <select value={value} onChange={(e) => { set(e.target.value); setSound(null); }} className={`${INPUT} mt-1`}>
                {voicesOf(gender).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select>
              <VoiceSample key={`${value}|${language}`} voice={value} role={role} language={language} />
            </label>
          ))}
        </div>
        {hasThird && partCount > 1 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">With three people this audio is made in {partCount} parts{alsoHinglish && language === 'english' ? `, and ${partCount} more for Hinglish` : ''}. Each part uses the voice limit once.</p>
        )}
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
