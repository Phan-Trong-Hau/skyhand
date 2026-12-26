import { describe, expect, it } from "vitest";
import { PcmPlayer } from "./playback";
import { FakeAudioContext } from "./testing";

const pcm = (samples: number) => new Int16Array(samples).fill(16384).buffer;

describe("PcmPlayer", () => {
  const make = () => {
    const ctx = new FakeAudioContext();
    return { ctx, player: new PcmPlayer(ctx as unknown as AudioContext) };
  };

  it("schedules chunks back to back, starting within 100 ms", () => {
    const { ctx, player } = make();
    player.push(pcm(2400));
    player.push(pcm(2400));
    const [a, b] = ctx.sources;
    expect(a!.startedAt).toBeLessThan(0.1);
    expect(b!.startedAt).toBeCloseTo(a!.startedAt! + 0.1);
    expect(a!.buffer!.sampleRate).toBe(24000);
    expect(a!.buffer!.data[0]).toBeCloseTo(0.5);
  });

  it("stops everything on flush and starts afresh", () => {
    const { ctx, player } = make();
    player.push(pcm(24000));
    player.push(pcm(24000));
    player.flush();
    expect(ctx.sources.every((s) => s.stopped)).toBe(true);
    player.push(pcm(2400));
    expect(ctx.sources[2]!.startedAt).toBeLessThan(0.1);
  });

  it("ignores empty and odd-sized chunks", () => {
    const { ctx, player } = make();
    player.push(new ArrayBuffer(0));
    player.push(new ArrayBuffer(1));
    expect(ctx.sources).toHaveLength(0);
    player.push(new ArrayBuffer(5));
    expect(ctx.sources[0]!.buffer!.data).toHaveLength(2);
  });

  it("goes on playing in silence while muted", () => {
    const { ctx, player } = make();
    player.mute(true);
    player.push(pcm(2400));
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.gains[0]!.gain.value).toBe(0);
    player.mute(false);
    expect(ctx.gains[0]!.gain.value).toBe(1);
  });

  it("closes its context once and ignores later chunks", () => {
    const { ctx, player } = make();
    player.close();
    player.close();
    player.push(pcm(10));
    expect(ctx.closes).toBe(1);
    expect(ctx.sources).toHaveLength(0);
    expect(player.level()).toBe(0);
  });
});
