import { describe, expect, it } from "vitest";
import { floatTo16k, rms } from "./pcm";

describe("floatTo16k", () => {
  it("downsamples 48 kHz to 16 kHz", () => {
    expect(floatTo16k(new Float32Array(480), 48000)).toHaveLength(160);
    expect(floatTo16k(new Float32Array(1764), 44100)).toHaveLength(640);
  });

  it("clips out-of-range samples", () => {
    expect([...floatTo16k(new Float32Array([1.5, -1.5, 1, -1, 0]), 16000)]).toEqual([
      32767, -32768, 32767, -32768, 0,
    ]);
  });

  it("averages the samples it merges", () => {
    expect(floatTo16k(new Float32Array([0.5, 0.5, -0.5, -0.5, -0.5, -0.5]), 48000)[0]).toBeCloseTo(
      (0.5 / 3) * 32767,
      -1,
    );
  });
});

describe("rms", () => {
  it("measures the level", () => {
    expect(rms(new Float32Array(4))).toBe(0);
    expect(rms(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rms(new Float32Array())).toBe(0);
  });
});
