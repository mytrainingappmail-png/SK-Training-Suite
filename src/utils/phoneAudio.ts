// The voice service answers with heavy, uncompressed sound (about 3 MB a minute). Speech stays clear at a third of
// that (16 kHz, G.711 mu-law inside a normal .wav file every browser plays), so it is shrunk before it is stored.

const OUT_RATE = 16000;

/** The samples inside a .wav file, or raw 16-bit sound as it comes. */
export function readPcm(bytes: Uint8Array, mime: string): { samples: Int16Array; rate: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  let start = 0;
  let length = bytes.length;
  let rate = Number(mime.match(/rate=(\d+)/)?.[1]) || 24000;
  if (bytes.length > 44 && tag(0) === 'RIFF') {
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = view.getUint32(at + 4, true);
      if (tag(at) === 'fmt ') rate = view.getUint32(at + 12, true);
      if (tag(at) === 'data') { start = at + 8; length = Math.min(size, bytes.length - start); break; }
      at += 8 + size + (size % 2);
    }
  }
  const samples = new Int16Array(Math.floor(length / 2));
  for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(start + i * 2, true);
  return { samples, rate };
}

function muLaw(sample: number): number {
  const sign = sample < 0 ? 0x80 : 0;
  const v = Math.min(32635, Math.abs(sample)) + 0x84;
  let exponent = 7;
  for (let mask = 0x4000; (v & mask) === 0 && exponent > 0; mask >>= 1) exponent -= 1;
  return ~(sign | (exponent << 4) | ((v >> (exponent + 3)) & 0x0f)) & 0xff;
}

export function toPhoneWav(samples: Int16Array, rate: number): Uint8Array {
  const n = Math.floor((samples.length * OUT_RATE) / rate);
  const out = new Uint8Array(44 + n);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i += 1) out[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + n, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 7, true); view.setUint16(22, 1, true);
  view.setUint32(24, OUT_RATE, true); view.setUint32(28, OUT_RATE, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, n, true);
  for (let i = 0; i < n; i += 1) {
    const at = (i * rate) / OUT_RATE;
    const a = Math.floor(at), b = Math.min(samples.length - 1, a + 1);
    out[44 + i] = muLaw(Math.round(samples[a] + (samples[b] - samples[a]) * (at - a)));
  }
  return out;
}

/** Several pieces of speech (one after another) as one .wav file. */
export function joinedSoundFile(parts: { audio: string; mime: string }[], name: string): File {
  const decoded = parts.map((p) => readPcm(Uint8Array.from(atob(p.audio), (c) => c.charCodeAt(0)), p.mime));
  const rate = decoded[0].rate;
  if (decoded.some((d) => d.rate !== rate)) throw new Error('The voice parts did not match. Please try again.');
  const all = new Int16Array(decoded.reduce((n, d) => n + d.samples.length, 0));
  let at = 0;
  for (const d of decoded) { all.set(d.samples, at); at += d.samples.length; }
  return new File([toPhoneWav(all, rate) as BlobPart], `${name}.wav`, { type: 'audio/wav' });
}

export function soundFile(base64: string, mime: string, name: string): File {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const { samples, rate } = readPcm(bytes, mime);
  return new File([toPhoneWav(samples, rate) as BlobPart], `${name}.wav`, { type: 'audio/wav' });
}
