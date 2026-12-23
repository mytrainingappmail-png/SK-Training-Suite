import { describe, expect, it } from 'vitest';
import { joinSamples, readPcm, toPhoneWav } from '../phoneAudio';

describe('shrinking the voice sound', () => {
  it('turns a second of 24 kHz sound into a 16 kHz wav a third of the size', () => {
    const second = new Int16Array(24000).fill(1000);
    const wav = toPhoneWav(second, 24000);
    expect(wav.length).toBe(44 + 16000);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(16000);
    expect(new DataView(wav.buffer).getUint16(20, true)).toBe(7); // mu-law
  });

  it('leaves a short quiet between joined parts, none at the ends', () => {
    expect(joinSamples([new Int16Array([5]), new Int16Array([7])], 10)).toEqual(new Int16Array([5, 0, 0, 0, 7]));
    expect(joinSamples([new Int16Array([5])], 10)).toEqual(new Int16Array([5]));
  });

  it('reads raw sound with its rate, and a wav file without its header', () => {
    const raw = new Uint8Array(new Int16Array([1, -2, 3]).buffer);
    expect(readPcm(raw, 'audio/L16;rate=8000')).toEqual({ samples: new Int16Array([1, -2, 3]), rate: 8000 });
    const wav = new Uint8Array(44 + 6);
    const view = new DataView(wav.buffer);
    wav.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
    wav.set([...'fmt '].map((c) => c.charCodeAt(0)), 12);
    view.setUint32(16, 16, true);
    view.setUint32(24, 24000, true);
    wav.set([...'data'].map((c) => c.charCodeAt(0)), 36);
    view.setUint32(40, 6, true);
    wav.set(raw, 44);
    expect(readPcm(wav, 'audio/wav')).toEqual({ samples: new Int16Array([1, -2, 3]), rate: 24000 });
  });
});
