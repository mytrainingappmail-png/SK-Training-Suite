// The owner's own recording (from the microphone or an uploaded file) turned into the same raw sound the AI voice
// gives, so the video maker treats both the same way.

const RATE = 24000;

export async function narrationFromRecording(blob: Blob): Promise<{ audio: Uint8Array; mime: string }> {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error('This recording could not be read. Try an MP3, WAV or M4A file, or record again.');
  } finally {
    void ctx.close();
  }
  if (decoded.duration > 150) throw new Error('One scene can have up to 2 minutes and 30 seconds of voice. Cut the recording shorter.');

  // one channel at 24 kHz
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const mono = (await offline.startRendering()).getChannelData(0);

  const bytes = new Uint8Array(mono.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < mono.length; i += 1) view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, mono[i])) * 32767), true);
  return { audio: bytes, mime: `audio/L16;rate=${RATE}` };
}

/** Records from the microphone until stop() is called. */
export async function startRecording(): Promise<{ stop: () => Promise<Blob> }> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone here.');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error('The microphone is blocked. Allow the microphone for this site and try again.');
  }
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  recorder.start();
  return {
    stop: () => new Promise((resolve) => {
      recorder.onstop = () => { stream.getTracks().forEach((t) => t.stop()); resolve(new Blob(parts, { type: recorder.mimeType })); };
      recorder.stop();
    }),
  };
}
