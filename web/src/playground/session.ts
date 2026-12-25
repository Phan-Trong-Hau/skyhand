/**
 * The site's demo: the app's own window over a made-up session. It plays the part of the server and
 * the model, with the app's rules for asking and stopping, and touches nothing outside the page.
 */
import type { Level } from "../lib/level";
import { messageText, type ServerEvent, type Who } from "../lib/protocol";
import { type AppState, initialState, type LocalEvent, reduce } from "../lib/store";
import { type Desktop, EMPTY, type Lang, type Point } from "./desktop";
import { asksFirst, type Job, JOB_NAMES, type JobName, JOBS, type Step, understand } from "./script";
import { MUTE, type Reader } from "./voice";

type Event = ServerEvent | LocalEvent;

/** Where the visitor is; the page around the demo explains it in its own language. */
export type Moment =
  | "ready" | "listening" | "arm" | "working" | "approve" | "countdown" | "done" | "refused" | "stopped" | "ended" | "unknown";

/** What the page around the demo is told. */
export interface Host {
  /** `voice` is whether an approval can be given by saying so. */
  moment: (moment: Moment, voice?: boolean) => void;
  armed: (armed: boolean) => void;
  /** `glide` is how long the pointer takes; `click` whether it presses as it gets there. */
  desktop: (desktop: Desktop, glide: number, click: boolean) => void;
  /** Whether it plays by itself. */
  tour: (state: Tour) => void;
  /** What is being said aloud, so far; null to take it away. */
  caption: (caption: Caption | null) => void;
  /** Whether the answers are read out. */
  speaker: (on: boolean) => void;
}
export interface Caption {
  who: Who;
  text: string;
  /** Whether there is more to come. */
  live: boolean;
}
export type Tour = "playing" | "held" | "off";

const TIMING = { glide: 700, settle: 650, countdown: 3000, answer: 30_000, lead: 500, reading: 20_000 };
/** How long a word takes: the user's, the model's, and the model's when it is read out. */
const WORD = { user: 190, model: 110, aloud: 260 };
/** When it plays by itself. `gap` is longer than the message box stays locked after an action. */
const TOUR = { before: 450, arm: 700, read: 2200, gap: 2800, again: 3000 };
const SLICE = 100;
/** One that the server uses in both languages, see language.py. */
export const CODE = "7";
type Answer = "button" | "voice" | "no";

const SAY = {
  hello: {
    vi: "Chào bạn, đây là bản mô phỏng. Hãy bấm micro để xem một câu nói mẫu, chọn một gợi ý, hoặc gõ vào đây.",
    en: "Hello, this is a simulation. Press the microphone for a spoken example, pick a suggestion, or type here.",
  },
  arm: {
    vi: "Điều khiển đang tắt nên mình chỉ xem được. Hãy bật công tắc ở bên dưới nhé.",
    en: "Control is off, so I can only watch. Please turn on the switch below.",
  },
  unknown: {
    vi: "Bản mô phỏng này chỉ biết các việc trong phần gợi ý.",
    en: "This simulation knows only the tasks in the suggestions.",
  },
  stop: { vi: "Mình dừng rồi.", en: "I have stopped." },
  noSound: { vi: "Máy này không có sẵn giọng đọc tiếng Việt.", en: "There is no English voice on this computer." },
  allow: { vi: `Cho phép ${CODE}`, en: `Allow ${CODE}` },
  no: { vi: "Không", en: "No" },
} satisfies Record<string, Record<Lang, string>>;

/** Thrown inside a job that something else has ended. */
class Ended extends Error {}

export class PlaygroundSession {
  private snapshot: { state: AppState; screen: null } = { state: initialState, screen: null };
  private readonly listeners = new Set<() => void>();
  private desktop: Desktop = EMPTY;
  private run = 0; // changes whenever what is under way must end
  private calls = 0;
  private hearingUntil = 0;
  private speakingUntil = 0;
  private reading: Promise<void> | null = null;
  private hearing = false; // a request is being spoken
  private spoken = false; // the last request was
  private examples = 0;
  private answering = ""; // the request that is being answered aloud
  private pending: JobName | null = null;
  private answer: ((answer: Answer) => void) | null = null;
  private task: Promise<void> = Promise.resolve(); // what it says or does now
  private working = false;
  private tours = 0; // changes whenever a tour must end
  private tour: Tour = "off";

  constructor(
    private readonly lang: Lang,
    private readonly host: Host,
    private readonly picture: (desktop: Desktop) => Promise<Blob | null>,
    private readonly reader: Reader = MUTE,
  ) {
    this.apply({ type: "level", level: "needed" }, { type: "served", on: true }, { type: "speaker", on: false });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start = (_options?: { mic: boolean }) => (this.task = this.open());

  private async open() {
    const run = this.begin();
    this.pending = null;
    this.apply({ type: "starting", mic: this.tour !== "off" });
    try {
      await this.wait(run, 700);
      this.apply({ type: "status", state: "connected", detail: "" }, { type: "screen", watching: true, many: false });
      if (this.state.level === "full") this.arm();
      this.host.moment("ready");
      await this.say(run, SAY.hello[this.lang]);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  end = () => {
    this.begin();
    this.pending = null;
    this.apply({ type: "ended", detail: "" });
    this.host.caption(null);
    this.host.armed(false);
    this.host.moment("ended");
  };

  arm = () => {
    if (this.state.phase !== "live") return;
    this.apply({ type: "armed", value: true });
    this.host.armed(true);
    const job = this.pending;
    this.pending = null;
    if (!job) return;
    if (this.spoken) this.apply({ type: "mic", on: true });
    this.task = this.work(job);
  };

  stop = (_by?: string) => {
    if (this.state.armed) this.host.moment("stopped");
    this.apply({ type: "stop_clicked" });
    this.drop();
    this.host.armed(false);
  };

  confirm = (id: string, allow: boolean) => {
    const open = this.state.confirm;
    if (open?.id !== id) return;
    if (open.decision === "countdown") {
      if (!allow) this.stop(); // as in the app: only STOP cancels now
      return;
    }
    this.apply(allow ? { type: "allow_clicked", id } : { type: "confirm_closed", id, allowed: false });
    this.answer?.(allow ? "button" : "no");
  };
  /** The visitor lets the demo say the words that approve. */
  sayAllow = () => {
    const { confirm } = this.state;
    if (confirm?.voice && this.answering !== confirm.id) void this.answerAloud(confirm.id, true);
  };

  sendText = (draft: string) => {
    const text = messageText(draft);
    if (!text || this.state.phase !== "live") return false;
    if (this.state.confirm || this.state.acting) {
      this.apply({ type: "sending", text }, { type: "text_refused", reason: "busy" });
      return true;
    }
    this.take(text);
    const job = understand(text);
    if (job === "stop") {
      this.stop();
      void this.reply(SAY.stop[this.lang]);
    } else if (job) this.task = this.work(job);
    else {
      this.host.moment("unknown");
      void this.reply(SAY.unknown[this.lang]);
    }
    return true;
  };

  /** One of the suggestions, as if the visitor said it. It may cut short what is under way. */
  pick = async (job: JobName) => {
    if (this.state.confirm) return;
    if (this.state.phase !== "live") void this.start();
    while (this.state.phase === "starting") await new Promise((done) => setTimeout(done, 50));
    if (this.state.phase !== "live") return;
    await (this.task = this.ask(job));
  };

  /** Plays by itself, from where it was held or from the start. */
  play = () => {
    if (this.tour === "off") void this.guide();
    else this.setTour("playing");
  };
  hold = () => {
    if (this.tour === "off") return;
    this.setTour("held");
    this.reader.quiet();
  };
  /** The visitor does something: from here on it is theirs. An approval that is open stays, for them to answer. */
  takeOver = () => {
    if (this.tour === "off") return;
    this.tours++;
    this.setTour("off");
    this.answering = "";
    if (this.state.confirm) {
      this.apply({ type: "turn_complete" });
      this.host.caption(null);
      return this.host.moment("approve", this.state.mic);
    }
    if (this.working) this.drop();
    this.apply({ type: "mic", on: false });
    this.host.moment("ready");
  };

  /** Never the real microphone: turned on, it hears the next example. */
  setMic = (on: boolean) => {
    if (on) void this.pick(JOB_NAMES[this.examples++ % JOB_NAMES.length]!);
    else if (this.hearing) this.drop();
    else this.apply({ type: "mic", on: false });
  };
  setSpeaker = (wanted: boolean) => {
    const on = wanted && this.reader.ready();
    this.apply({ type: "speaker", on, problem: wanted && !on ? SAY.noSound[this.lang] : undefined });
    this.host.speaker(on);
    if (!on) this.reader.quiet();
  };
  setLevel = async (level: Level) => this.apply({ type: "level", level });
  pause = () => {
    this.drop();
    this.apply({ type: "armed", value: false });
    this.host.armed(false);
  };
  resume = () => this.arm();
  stopSharing = () => {};
  loadKey = async (): Promise<void> => {};
  micLevel = () => (Date.now() < this.hearingUntil ? 0.08 * (1 + Math.sin(Date.now() / 90)) + 0.04 : 0);
  outLevel = () => (this.reading || Date.now() < this.speakingUntil ? 0.09 * (1 + Math.sin(Date.now() / 130)) + 0.02 : 0);

  private get state() {
    return this.snapshot.state;
  }

  private setTour(tour: Tour) {
    this.tour = tour;
    this.host.tour(tour);
  }

  /** Every job in turn, again and again: asked for, and approved or refused, by voice. */
  private async guide() {
    const tour = ++this.tours;
    const nap = (ms: number) => this.rest(tour, ms);
    const { phase, lines } = this.state;
    let fresh = (phase === "starting" || phase === "live") && !lines.some(({ who }) => who === "user");
    this.setTour("playing");
    try {
      for (;;) {
        if (!fresh) this.startAfresh();
        fresh = false;
        await this.task;
        await nap(TOUR.before);
        for (const name of JOB_NAMES) {
          await (this.task = this.ask(name));
          if (this.pending) {
            await nap(TOUR.arm);
            this.arm();
            await this.task;
          }
          await nap(TOUR.gap);
        }
        await nap(TOUR.again);
      }
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  private startAfresh() {
    this.desktop = EMPTY;
    this.host.desktop(EMPTY, 0, false);
    this.host.armed(false);
    void this.start();
  }

  /** As in the app, what is said acts at once, without the countdown that follows the button. */
  private async answerAloud(id: string, allow: boolean) {
    const tour = this.tours;
    this.answering = id;
    const wait = async (ms: number) => {
      await this.rest(tour, ms);
      const { confirm } = this.state;
      if (confirm?.id !== id || confirm.decision !== "pending") throw new Ended();
    };
    try {
      if (this.tour !== "off") await wait(TOUR.read);
      await this.utter("user", SAY[allow ? "allow" : "no"][this.lang], wait);
      this.apply({ type: "confirm_closed", id, allowed: allow });
      this.answer?.(allow ? "voice" : "no");
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  /** A request that is spoken, and then done. */
  private async ask(name: JobName) {
    const run = this.begin();
    this.pending = null;
    this.working = this.hearing = this.spoken = true;
    this.apply({ type: "acting", value: false }, { type: "turn_complete" }, { type: "mic", on: true });
    this.host.moment("listening");
    try {
      await this.wait(run, TIMING.lead);
      await this.utter("user", JOBS[name].ask[this.lang], (ms) => this.wait(run, ms));
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
      return;
    }
    await this.work(name);
  }

  /** A typed message. */
  private take(text: string) {
    this.begin();
    this.spoken = false;
    this.apply(
      { type: "acting", value: false },
      { type: "turn_complete" },
      { type: "mic", on: false },
      { type: "sending", text },
      { type: "transcript", who: "user", text, typed: true },
      { type: "turn_complete" },
    );
  }

  private async work(name: JobName) {
    const run = this.begin();
    const job: Job = JOBS[name];
    this.pending = null;
    this.working = true;
    try {
      await this.wait(run, 450);
      if (!this.state.armed && job.steps.length) {
        this.pending = name;
        this.host.moment("arm");
        return await this.say(run, SAY.arm[this.lang]);
      }
      this.host.moment("working");
      await this.say(run, job.begin[this.lang]);
      for (const step of job.steps) {
        if (!(await this.act(run, step))) {
          this.host.moment("refused");
          return await this.say(run, job.refused[this.lang]);
        }
      }
      this.host.moment("done");
      await this.say(run, (typeof job.done === "function" ? job.done(this.desktop) : job.done)[this.lang]);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    } finally {
      if (run === this.run) {
        this.working = false;
        // It is on only while the demo speaks for the visitor, who might think it hears them.
        if (this.tour === "off") this.apply({ type: "mic", on: false });
      }
    }
  }

  /** One action, asked for first where the level says so. False if the user refused it. */
  private async act(run: number, { name, args: make, change }: Step): Promise<boolean> {
    const args = make(this.lang);
    const id = `play-${this.calls++}`;
    const done = (result: { ok: true } | { error: string }) =>
      this.apply({ type: "action", id, name, args, result }, { type: "acting", value: false });
    if (this.state.level && asksFirst(this.state.level, name, args)) {
      const picture = name === "click" ? await this.picture(this.desktop) : undefined;
      this.check(run);
      const voice = this.state.mic;
      this.host.moment("approve", voice);
      const request = { type: "confirm_request", id, name, args, code: CODE, voice } as const;
      this.apply(picture === undefined ? request : { ...request, picture });
      // By itself it allows everything but deleting, to show both answers.
      if (this.tour !== "off") void this.answerAloud(id, !(args.keys as string[] | undefined)?.includes("delete"));
      const answer = await this.wait(run, TIMING.answer, true);
      this.answer = null;
      if (answer === "no") {
        done({ error: "user did not approve" });
        return false;
      }
      if (answer === "button") {
        this.host.moment("countdown");
        await this.wait(run, TIMING.countdown);
        this.apply({ type: "confirm_done", id });
      }
      this.host.moment("working");
      await this.wait(run, 400);
    }
    this.apply({ type: "acting", value: true });
    if (name === "click" || name === "scroll") {
      const cursor: Point = [args.x as number, args.y as number];
      this.desktop = { ...this.desktop, cursor };
      this.host.desktop(this.desktop, TIMING.glide, name === "click");
      await this.wait(run, TIMING.glide);
    }
    this.desktop = change(this.desktop, this.lang);
    this.host.desktop(this.desktop, name === "scroll" ? TIMING.settle : 0, false);
    done({ ok: true });
    await this.wait(run, TIMING.settle);
    return true;
  }

  private async reply(text: string) {
    try {
      await this.say(this.run, text);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  /** The model, which may be read out too. */
  private async say(run: number, text: string) {
    const reading = this.state.speaker ? this.reader.read(text) : null;
    this.reading = reading;
    try {
      await this.utter("model", text, (ms) => this.wait(run, ms), reading);
    } finally {
      if (this.reading === reading) this.reading = null;
    }
  }

  /** Word by word, as it is heard; `wait` throws once it must end. */
  private async utter(who: Who, text: string, wait: (ms: number) => Promise<unknown>, reading: Promise<void> | null = null) {
    const pace = WORD[reading ? "aloud" : who];
    let said = "";
    for (const word of text.split(/(?<= )/)) {
      said += word;
      this[who === "user" ? "hearingUntil" : "speakingUntil"] = Date.now() + pace * 2.5;
      this.apply({ type: "transcript", who, text: word });
      this.host.caption({ who, text: said, live: true });
      await wait(pace);
    }
    if (reading) await Promise.race([reading, this.sleep(TIMING.reading)]);
    await wait(0);
    this.apply({ type: "turn_complete" });
    this.host.caption({ who, text: said, live: false });
    await wait(350);
  }

  private begin() {
    this.working = this.hearing = false;
    this.answer = null;
    this.reader.quiet();
    return ++this.run;
  }
  /** Ends what is under way, in the middle of a word if need be. */
  private drop() {
    this.begin();
    this.pending = null;
    this.apply({ type: "acting", value: false }, { type: "turn_complete" }, { type: "mic", on: false });
    this.host.caption(null);
  }
  private check(run: number) {
    if (run !== this.run) throw new Ended();
  }
  private async wait(run: number, ms: number, asking = false): Promise<Answer> {
    this.check(run);
    const answer = await this.sleep(ms, asking);
    this.check(run);
    return answer;
  }
  private async rest(tour: number, ms: number) {
    await this.sleep(ms);
    if (tour !== this.tours) throw new Ended();
  }
  /** Until the time is up, which does not pass while a tour is held, or with `asking` until the user has answered. */
  private sleep(ms: number, asking = false): Promise<Answer> {
    return new Promise((resolve) => {
      let left = ms;
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        const held = this.tour === "held";
        if (left <= 0 && !held) return resolve("no");
        const slice = held ? SLICE : Math.min(left, SLICE);
        timer = setTimeout(() => {
          if (!held) left -= slice;
          tick();
        }, slice);
      };
      tick();
      if (!asking) return;
      this.answer = (answer) => {
        clearTimeout(timer);
        resolve(answer);
      };
    });
  }

  private apply(...events: Event[]) {
    this.snapshot = { ...this.snapshot, state: events.reduce(reduce, this.snapshot.state) };
    this.listeners.forEach((listener) => listener());
  }
}
