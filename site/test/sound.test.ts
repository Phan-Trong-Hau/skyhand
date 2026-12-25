import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { another, clicks, sound } from "../src/sound";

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
    play("key");
    expect(loaded).toHaveLength(files.length);
    expect(played).toHaveLength(1);
  });

  it("is quiet, varies, and has others for the space bar and Backspace", () => {
    const { played, play } = browser({});
    for (let i = 0; i < 40; i++) play("key");
    const urls = played.map(({ url }) => url);
    expect(urls.every((url, i) => url !== urls[i - 1] && url.includes("/key-"))).toBe(true);
    expect(new Set(urls).size).toBeGreaterThan(3);
    expect(Math.max(...played.map(({ volume }) => volume))).toBeLessThanOrEqual(0.5);
    play("space");
    play("back");
    play("space");
    expect(played.slice(-3).map(({ url }) => /(\w+)\.mp3/.exec(url)![1])).toEqual(["space", "back", "space"]);
  });

  it("can be turned off, and stays off on the next visit", () => {
    const store = {};
    const first = browser(store);
    expect(first.toggle.pressed).toBe("true");
    first.click();
    expect(first.toggle.pressed).toBe("false");
    const next = browser(store);
    expect(next.toggle.pressed).toBe("false");
    next.play("key");
    expect(next.loaded).toEqual([]);
    next.click();
    next.play("key");
    expect(next.played).toHaveLength(1);
    expect(store).toEqual({});
  });

  it("works where nothing can be stored", () => {
    const { play, played, click } = browser(null);
    click();
    play("key");
    expect(played).toEqual([]);
  });

  it("never picks the last one again", () => {
    for (let last = 0; last < 5; last++) for (const random of [0, 0.5, 0.999]) expect(another(5, last, random)).not.toBe(last);
  });
});

it("clicks as the mouse's button goes down and up, but for a finger only once it has tapped", () => {
  vi.useFakeTimers();
  const page = new EventTarget();
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  const card = new EventTarget();
  const heard: string[] = [];
  clicks(card as HTMLElement, (kind) => heard.push(kind));
  const fire = (on: EventTarget, name: string, pointerType: string) => on.dispatchEvent(Object.assign(new Event(name), { pointerType, button: 0 }));
  fire(card, "pointerdown", "mouse");
  expect(heard).toEqual(["down"]);
  fire(page, "pointerup", "mouse");
  fire(card, "click", "mouse");
  fire(page, "pointerup", "mouse"); // pressed elsewhere
  expect(heard).toEqual(["down", "up"]);
  fire(card, "pointerdown", "touch");
  fire(page, "pointercancel", "touch"); // it was a scroll
  expect(heard).toHaveLength(2);
  fire(card, "click", "touch");
  vi.runAllTimers();
  expect(heard).toEqual(["down", "up", "down", "up"]);
  vi.useRealTimers();
});

it("names the source and the licence of every recording, and keeps them tiny", () => {
  const readme = readFileSync(join(folder, "README.md"), "utf8");
  expect(readme).toContain("creativecommons.org/publicdomain/zero/1.0/");
  expect(readme.match(/https:\/\/freesound\.org\/people\/\w+\/sounds\/\d+\//g)).toHaveLength(2);
  expect(files).toHaveLength(12);
  for (const name of files) {
    if (/^key-[2-5]/.test(name)) continue; // "key-1.mp3 to key-6.mp3"
    expect(readme).toContain(`\`${name}\``);
  }
  for (const name of files) expect(statSync(join(folder, name)).size, name).toBeLessThan(4096);
});
