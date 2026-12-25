/**
 * The sound of the keys on the third card: recordings (sound/README.md), fetched at the first press
 * and not before. Plain audio elements, so that the page's CSP need not allow any connection.
 */
const FILES = import.meta.glob<string>("./sound/*.mp3", { eager: true, query: "?url", import: "default" });
const MUTED = "skyhand-keys-muted";

/** One of `count`, but not the last one again. */
export const another = (count: number, last: number, random = Math.random()) =>
  last < 0 ? Math.floor(random * count) : (last + 1 + Math.floor(random * (count - 1))) % count;

/** Only this choice is kept, and only if the browser lets us. */
function remembered(): boolean {
  try {
    return localStorage.getItem(MUTED) === "1";
  } catch {
    return false;
  }
}
function remember(muted: boolean) {
  try {
    if (muted) localStorage.setItem(MUTED, "1");
    else localStorage.removeItem(MUTED);
  } catch {
    // It holds for this visit.
  }
}

/** Sets up the button that turns the sound on and off, and returns what plays a key. */
export function sound(toggle: HTMLButtonElement): (space: boolean) => void {
  let muted = remembered();
  let clips: { keys: HTMLAudioElement[]; space: HTMLAudioElement } | undefined;
  let last = -1;
  const show = () => toggle.setAttribute("aria-pressed", String(!muted));
  show();
  toggle.addEventListener("click", () => {
    muted = !muted;
    remember(muted);
    show();
  });

  const fetched = () => {
    const load = ([, url]: [string, string]) => Object.assign(new Audio(url), { preload: "auto", preservesPitch: false });
    const [spaces, keys] = [true, false].map((space) => Object.entries(FILES).filter(([name]) => name.includes("space") === space).map(load));
    return { keys: keys!, space: spaces![0]! };
  };
  return (space) => {
    if (muted) return;
    clips ??= fetched();
    if (!space) last = another(clips.keys.length, last);
    const clip = space ? clips.space : clips.keys[last]!;
    clip.currentTime = 0;
    clip.volume = 0.35 + Math.random() * 0.15;
    clip.playbackRate = 0.94 + Math.random() * 0.12;
    clip.play().catch(() => {}); // refused by the browser: the keys work without
  };
}
