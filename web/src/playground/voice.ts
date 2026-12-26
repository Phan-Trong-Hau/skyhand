/** Reads what Skyhand answers in the site's demo, only with a voice that is on this computer: others would send the text away. */
import type { Lang } from "./desktop";

export interface Reader {
  /** Whether there is such a voice. The browser may find one later. */
  ready: () => boolean;
  /** Until it has been read, or cut short. */
  read: (text: string) => Promise<void>;
  quiet: () => void;
}

export const MUTE: Reader = { ready: () => false, read: async () => {}, quiet() {} };

export function reader(lang: Lang, changed: () => void, synth: SpeechSynthesis | undefined = globalThis.speechSynthesis): Reader {
  if (!synth) return MUTE;
  const voice = () => synth.getVoices().find((one) => one.localService && one.lang.toLowerCase().startsWith(lang));
  // The browser may forget what nobody holds, and then never says that it ended.
  let current: { words: SpeechSynthesisUtterance; end: () => void } | null = null;
  const quiet = () => {
    if (!current) return;
    current.end();
    synth.cancel();
  };
  synth.addEventListener?.("voiceschanged", changed);
  addEventListener("pagehide", quiet);
  return {
    ready: () => voice() !== undefined,
    quiet,
    read: (text) =>
      new Promise((resolve) => {
        quiet();
        const own = voice();
        if (!own) return resolve();
        const words = new SpeechSynthesisUtterance(text);
        words.voice = own;
        words.lang = own.lang;
        const end = () => {
          if (current?.words === words) current = null;
          resolve();
        };
        words.onend = words.onerror = end;
        current = { words, end };
        synth.speak(words);
      }),
  };
}
