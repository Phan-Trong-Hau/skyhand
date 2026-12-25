import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { another, sound } from "../src/sound";

const folder = join(import.meta.dirname, "../src/sound");
const files = readdirSync(folder).filter((name) => name.endsWith(".mp3"));

/** A browser with as much of audio and storage as the sounds need. */
function browser(store: Record<string, string> | null) {
  const loaded: string[] = [];
  const played: { url: string; volume: number }[] = [];
  vi.stubGlobal("Audio", class {
    volume = 1;
    constructor(readonly url: string) {
      loaded.push(url);
    }
    async play() {
      played.push({ url: this.url, volume: this.volume });
    }
  });
  const refuse = () => {
    throw new Error("storage is off");
  };
  vi.stubGlobal("localStorage", store ? {
    getItem: (name: string) => store[name] ?? null,
    setItem: (name: string, value: string) => (store[name] = value),
    removeItem: (name: string) => delete store[name],
  } : { getItem: refuse, setItem: refuse, removeItem: refuse });
  const toggle = Object.assign(new EventTarget(), { pressed: "", setAttribute: (_: string, value: string) => (toggle.pressed = value) });
  const play = sound(toggle as unknown as HTMLButtonElement);
  return { loaded, played, toggle, play, click: () => toggle.dispatchEvent(new Event("click")) };
}
afterEach(() => vi.unstubAllGlobals());

describe("the sound of the keys", () => {
  it("loads nothing before the first press", () => {
    const { loaded, played, play } = browser({});
    expect(loaded).toEqual([]);
    play(false);
    expect(loaded).toHaveLength(files.length);
    expect(played).toHaveLength(1);
  });

  it("is quiet, varies, and has its own for the space bar", () => {
    const { played, play } = browser({});
    for (let i = 0; i < 40; i++) play(false);
    const urls = played.map(({ url }) => url);
    expect(urls.every((url, i) => url !== urls[i - 1] && !url.includes("space"))).toBe(true);
    expect(new Set(urls).size).toBeGreaterThan(3);
    expect(Math.max(...played.map(({ volume }) => volume))).toBeLessThanOrEqual(0.5);
    play(true);
    expect(played.at(-1)!.url).toContain("space");
  });

  it("can be turned off, and stays off on the next visit", () => {
    const store = {};
    const first = browser(store);
    expect(first.toggle.pressed).toBe("true");
    first.click();
    expect(first.toggle.pressed).toBe("false");
    const next = browser(store);
    expect(next.toggle.pressed).toBe("false");
    next.play(false);
    expect(next.loaded).toEqual([]);
    next.click();
    next.play(false);
    expect(next.played).toHaveLength(1);
    expect(store).toEqual({});
  });

  it("works where nothing can be stored", () => {
    const { play, played, click } = browser(null);
    click();
    play(false);
    expect(played).toEqual([]);
  });

  it("never picks the last one again", () => {
    for (let last = 0; last < 5; last++) for (const random of [0, 0.5, 0.999]) expect(another(5, last, random)).not.toBe(last);
  });
});

it("names the source and the licence of every recording, and keeps them tiny", () => {
  const readme = readFileSync(join(folder, "README.md"), "utf8");
  expect(readme).toContain("creativecommons.org/publicdomain/zero/1.0/");
  for (const name of files) {
    expect(readme).toMatch(new RegExp(`\`${name}\` \\| \\[.+\\]\\(https://freesound.org/people/StavSounds/sounds/\\d+/\\)`));
    expect(statSync(join(folder, name)).size, name).toBeLessThan(4096);
  }
});
