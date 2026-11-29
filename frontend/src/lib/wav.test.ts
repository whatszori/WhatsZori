import { describe, expect, it } from 'vitest';
import { encodeWav, toBase64 } from './wav';

describe('wav', () => {
  it('writes a 16 kHz mono PCM header and clamps samples', () => {
    const w = encodeWav(new Float32Array([0, 1, -1, 2]));
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(40, true)).toBe(8);
    expect(v.getInt16(46, true)).toBe(0x7fff);
    expect(v.getInt16(48, true)).toBe(-0x8000);
    expect(v.getInt16(50, true)).toBe(0x7fff);
  });
  it('base64s big buffers', () => {
    const b = new Uint8Array(200_000).fill(65);
    expect(atob(toBase64(b)).length).toBe(200_000);
  });
});
