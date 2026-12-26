/**
 * The keyboard on the third card: real buttons that lie exactly over the drawn caps, and the real
 * keyboard while the card is on the screen. What is typed is shown on the card and kept nowhere else.
 */
export interface Key {
  id: string;
  /** From the top row, 0. */
  row: number;
  /** The centre, from the middle of the board, and half the width; the letters are 1 apart. */
  x: number;
  half: number;
}

const row = (ids: string, at: number, n: number): Key[] => [...ids].map((id, i) => ({ id, row: n, x: at + i, half: 0.5 }));
const wide = (id: string, n: number, x: number, half = 0.75): Key => ({ id, row: n, x, half });

/** In the order in which the shader (gl/cards.ts) counts them. */
export const KEYS: readonly Key[] = [
  ...row("qwertyuiop", -4.5, 0),
  ...row("asdfghjkl", -4, 1),
  wide("esc", 2, -4.25), ...row("zxcvbnm", -3, 2), wide("back", 2, 4.25),
  wide(",", 3, -4.25), wide(" ", 3, 0, 3.5), wide(".", 3, 4.25),
];
/** From one row to the next. */
export const ROW = 1.1;

const LONGEST = 22; // what the readout has room for
const SHORTEST_MS = 90; // a quick tap still goes all the way down

export function edit(text: string, typed: string): string {
  if (typed === "esc") return "";
  if (typed === "back") return [...text].slice(0, -1).join("");
  return [...text, typed].slice(-LONGEST).join("");
}

type Pressed = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "defaultPrevented"> & { target: unknown };

const FIELD = "textarea, select, [contenteditable]:not([contenteditable=false]), input:not([type=radio], [type=checkbox])";

/** What a real key types here and the cap it moves, -1 if there is none; null if it is not for us. */
export function meant({ key, code, ctrlKey, metaKey, altKey, defaultPrevented, target }: Pressed): { typed: string; cap: number } | null {
  if (defaultPrevented || ctrlKey || metaKey || altKey) return null;
  const within = target as Partial<Element> | null;
  if (within?.closest?.(FIELD)) return null;
  if (key === " " && within?.closest?.("button, summary, input")) return null; // it presses that instead
  const named: Record<string, string> = { Escape: "esc", Backspace: "back" };
  // An input method may hide the letter, but not which key it was.
  const typed = named[key] ?? ([...key].length === 1 ? key : (/^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? ""));
  if (!typed) return null;
  const plain = named[key] ? typed : typed.normalize("NFD")[0]!.toLowerCase().replace("đ", "d");
  return { typed, cap: KEYS.findIndex(({ id }) => id === plain) };
}

export interface Spring {
  at: number;
  speed: number;
}

/** Moves towards `to`, past it, and back: a cap on its switch. */
export function spring(state: Spring, to: number, seconds: number) {
  for (let left = seconds; left > 1e-6; left -= 1 / 240) {
    const step = Math.min(left, 1 / 240);
    state.speed += ((to - state.at) * 1100 - state.speed * 27) * step;
    state.at += state.speed * step;
  }
}

/** How the board is held, turned about x, y and z; where it is; and how many keys make one unit of the scene. */
export const held = (x: number, y: number, turn: number) => [-0.64 + y * 0.1, 0.1 - x * 0.16, -0.1 + turn * 0.35] as const;
const AT_REST = held(0, 0, 0);
export const MIDDLE = [0.03, -0.24, 0] as const;
export const SCALE = 3.95;
const TOP = 0.42; // of a cap, above the board's middle
const PX = 40; // for one key, in the box of buttons before it is laid on the board

/** The CSS transform that lays the box of buttons on the drawn caps, by the same camera as the shader's. */
export function laid([a, b, c]: readonly number[], width: number, height: number, size = Math.min(width, height)): string {
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a!), Math.sin(a!), Math.cos(b!), Math.sin(b!), Math.cos(c!), Math.sin(c!)];
  // The directions of the board's own x, y and z in the scene.
  const across = [cb * cc, cb * sc, -sb];
  const along = [sa * sb * cc - ca * sc, sa * sb * sc + ca * cc, sa * cb];
  const up = [ca * sb * cc + sa * sc, ca * sb * sc - sa * cc, ca * cb];
  const zoom = (size / 2) * (1.4 / 0.3);
  const seen = ([x, y, z]: number[], w: number) => {
    const far = w - z!;
    return [zoom * x! + (width / 2) * far, -zoom * y! + (height / 2) * far, 0, far].map((v) => v / 7);
  };
  const corner = MIDDLE.map((v, i) => v + (-5 * across[i]! + 2 * ROW * along[i]! + TOP * up[i]!) / SCALE);
  const per = 1 / SCALE / PX;
  const columns = [seen(across.map((v) => v * per), 0), seen(along.map((v) => -v * per), 0), [0, 0, 1, 0], seen(corner, 7)];
  return `matrix3d(${columns.flat().map((v) => v.toFixed(7)).join()})`;
}

const springs = KEYS.map((): Spring => ({ at: 0, speed: 0 }));
const down = new Set<number>();
let wake = (_ms: number) => {};
let live = false; // drawn by the scene, not the picture
let perform = () => {};

/** For the scene: the caps after so many seconds more, from 0 to 1 and a little beyond. */
export function settle(seconds: number): readonly Spring[] {
  springs.forEach((cap, i) => spring(cap, down.has(i) ? 1 : 0, seconds));
  return springs;
}

/** The scene is there: `wake` makes it draw for a while. */
export function drawn(waker: (ms: number) => void) {
  wake = waker;
  live = true;
  perform();
}

/** What each key sounds like. */
const voice = (typed: string) => (typed === " " ? "space" : typed === "back" ? "back" : "key");

/** `sound` plays a key; not when the board types by itself. */
export function start(card: HTMLElement, sound: (kind: "key" | "space" | "back") => void) {
  const box = card.querySelector<HTMLElement>(".keys")!;
  const buttons = [...box.querySelectorAll("button")];
  const readout = card.querySelector("output")!;
  const since = new Map<number, number>();
  let text = "";
  let touched = false;
  let visible = false;

  const show = (next: string) => {
    text = next;
    readout.textContent = text;
  };
  const press = (cap: number) => {
    if (cap < 0) return;
    down.add(cap);
    since.set(cap, performance.now());
    buttons[cap]!.classList.add("down");
    wake(1200);
  };
  const release = (cap: number) => {
    const pressed = since.get(cap);
    if (pressed === undefined) return;
    setTimeout(() => {
      if (since.get(cap) !== pressed) return; // pressed again since
      since.delete(cap);
      down.delete(cap);
      buttons[cap]!.classList.remove("down");
      wake(1200);
    }, Math.max(0, pressed + SHORTEST_MS - performance.now()));
  };
  const type = (typed: string) => {
    if (!touched) {
      touched = true;
      text = "";
      readout.setAttribute("aria-live", "polite");
    }
    show(edit(text, typed));
  };

  // Nothing here stops an event of the keyboard: shortcuts and scrolling stay the browser's.
  const real = new Map<string, number>();
  addEventListener("keydown", (event) => {
    const found = visible && !event.repeat ? meant(event) : null;
    if (!found) return;
    real.set(event.code, found.cap);
    press(found.cap);
    sound(voice(found.typed));
    type(found.typed);
  });
  addEventListener("keyup", ({ code }) => {
    release(real.get(code) ?? -1);
    real.delete(code);
  });

  const at = (target: EventTarget | null) => buttons.indexOf((target as Element).closest("button")!);
  const fingers = new Map<number, number>();
  let sounded = false;
  box.addEventListener("mousedown", (event) => event.preventDefault()); // a click leaves the focus where it is
  box.addEventListener("pointerdown", ({ target, pointerId, pointerType, button }) => {
    if (button !== 0) return;
    sounded = pointerType !== "touch"; // a finger may only be scrolling: it sounds with the click
    if (sounded && at(target) >= 0) sound(voice(KEYS[at(target)]!.id));
    fingers.set(pointerId, at(target));
    press(at(target));
  });
  const lift = ({ pointerId }: PointerEvent) => {
    release(fingers.get(pointerId) ?? -1);
    fingers.delete(pointerId);
  };
  addEventListener("pointerup", lift);
  addEventListener("pointercancel", lift);
  box.addEventListener("click", ({ target, detail }) => {
    const cap = at(target);
    if (cap < 0) return;
    if (detail === 0 || !sounded) sound(voice(KEYS[cap]!.id));
    type(KEYS[cap]!.id);
    if (detail > 0) return;
    press(cap); // from the keyboard or a screen reader
    release(cap);
  });
  addEventListener("blur", () => {
    for (const cap of [...since.keys()]) release(cap);
    real.clear();
    fingers.clear();
  });

  let performed = false;
  /** Types a word by itself, once, to show what the keys are for. */
  const act = async () => {
    if (!live || !visible || performed || touched) return;
    performed = true;
    const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
    await pause(500);
    for (const letter of box.dataset.typed!) {
      if (touched || !visible) break;
      const { cap } = meant({ key: letter, code: "", ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: null })!;
      press(cap);
      release(cap);
      show(edit(text, letter));
      await pause(170);
    }
    await pause(1500);
    if (!touched) show("");
  };
  perform = () => void act();
  new IntersectionObserver(
    (entries) => {
      visible = entries.at(-1)!.intersectionRatio >= 0.5;
      void act();
    },
    { threshold: 0.5 },
  ).observe(card);

  // Over the picture, until the scene is there and lays them itself.
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = box.parentElement!;
    if (!live) box.style.transform = laid(AT_REST, width, height, 330 * Math.min(width / 360, height / 330));
  }).observe(box.parentElement!);
  for (const part of card.querySelectorAll<HTMLElement>("[data-try]")) part.hidden = false;
}
