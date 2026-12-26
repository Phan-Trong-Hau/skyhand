/**
 * The sounds of the keyboard and the mouse to try: recordings (sound/README.md), fetched at the first
 * press and not before. Plain audio elements, so that the page's CSP need not allow any connection.
 */
const FILES = import.meta.glob<string>("./sound/*.mp3", { eager: true, query: "?url", import: "default" });
const MUTED = "skyhand-keys-muted";

/** One of `count`, but not the last one again. */
export const another = (count: number, last: number, random = Math.random()) =>
  last < 0 || count < 2 ? Math.floor(random * count) : (last + 1 + Math.floor(random * (count - 1))) % count;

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

/** A letter, the space bar, Backspace; and the mouse's button as it goes down and up. */
export type Sound = "key" | "space" | "back" | "down" | "up";

/** Sets up the button that turns all sounds on and off, and returns what plays one. */
export function sound(toggle: HTMLButtonElement): (kind: Sound) => void {
  let muted = remembered();
  let clips: Map<string, { audio: HTMLAudioElement[]; last: number }> | undefined;
  const show = () => toggle.setAttribute("aria-pressed", String(!muted));
  show();
  toggle.addEventListener("click", () => {
    muted = !muted;
    remember(muted);
    show();
  });

  const fetched = () => {
    const found: NonNullable<typeof clips> = new Map();
    for (const [file, url] of Object.entries(FILES)) {
      const kind = /([a-z]+)(-\d+)?\.mp3$/.exec(file)![1]!;
      if (!found.has(kind)) found.set(kind, { audio: [], last: -1 });
      found.get(kind)!.audio.push(Object.assign(new Audio(url), { preload: "auto", preservesPitch: false }));
    }
    return found;
  };
  return (kind) => {
    if (muted) return;
    clips ??= fetched();
    const variants = clips.get(kind)!;
    variants.last = another(variants.audio.length, variants.last);
    const clip = variants.audio[variants.last]!;
    clip.currentTime = 0;
    clip.volume = 0.4 + Math.random() * 0.1;
    clip.playbackRate = 0.96 + Math.random() * 0.08;
    clip.play().catch(() => {}); // refused by the browser: all else works without
  };
}

const TAP_MS = 80;

/** The mouse's card clicks: down and up with a mouse, both at once after a tap, which may have been a scroll until then. */
export function clicks(card: HTMLElement, play: (kind: Sound) => void) {
  let down = false;
  card.addEventListener("pointerdown", ({ button, pointerType }) => {
    if (button !== 0 || pointerType === "touch") return;
    down = true;
    play("down");
  });
  addEventListener("pointerup", () => {
    if (down) play("up");
    down = false;
  });
  addEventListener("pointercancel", () => (down = false));
  card.addEventListener("click", (event) => {
    if ((event as PointerEvent).pointerType !== "touch") return;
    play("down");
    setTimeout(() => play("up"), TAP_MS);
  });
}
