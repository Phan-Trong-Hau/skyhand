import { afterEach, expect, it, vi } from "vitest";
import { reader } from "./voice";

class Utterance {
  voice: unknown = null;
  lang = "";
  onend = () => {};
  constructor(readonly text: string) {}
}
afterEach(() => vi.unstubAllGlobals());

function browser(...voices: [lang: string, localService: boolean][]) {
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("addEventListener", () => {});
  const spoken: Utterance[] = [];
  const synth = {
    getVoices: () => voices.map(([lang, localService]) => ({ lang, localService })),
    speak: (words: Utterance) => spoken.push(words),
    cancel: vi.fn(),
  };
  return { spoken, synth: synth as unknown as SpeechSynthesis, cancel: synth.cancel };
}

it("uses only a voice of the page's language that is on the computer", async () => {
  const none = browser(["en-US", false], ["vi-VN", true]);
  const mute = reader("en", () => {}, none.synth);
  expect(mute.ready()).toBe(false);
  await mute.read("Hello"); // ends at once
  expect(none.spoken).toEqual([]);

  const some = browser(["en-US", false], ["en_GB", true]);
  const english = reader("en", () => {}, some.synth);
  expect(english.ready()).toBe(true);
  const reading = english.read("Hello");
  expect(some.spoken).toMatchObject([{ text: "Hello", lang: "en_GB", voice: { localService: true } }]);
  some.spoken[0]!.onend();
  await reading;
  english.quiet();
  expect(some.cancel).not.toHaveBeenCalled();
});

it("can be cut short", async () => {
  const { synth, cancel } = browser(["vi-VN", true]);
  const vietnamese = reader("vi", () => {}, synth);
  const reading = vietnamese.read("Xin chào");
  vietnamese.quiet();
  await reading;
  expect(cancel).toHaveBeenCalledOnce();
});

it("does without a browser that cannot speak", () => {
  expect(reader("en", () => {}, undefined).ready()).toBe(false);
});
