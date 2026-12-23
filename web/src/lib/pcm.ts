const OUTPUT_RATE = 16000;

/** Downsample to 16 kHz s16, averaging the samples each output one covers. */
export function floatTo16k(input: Float32Array, inputRate: number): Int16Array<ArrayBuffer> {
  const ratio = inputRate / OUTPUT_RATE;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j] ?? 0;
    const sample = Math.max(-1, Math.min(1, sum / (to - from)));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

/** Root mean square, 0..1. */
export function rms(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}
