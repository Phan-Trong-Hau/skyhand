/**
 * The site's demo: the app's own window over a made-up session. It plays the part of the server and
 * the model, with the app's rules for asking and stopping, and touches nothing outside the page.
 */
import type { Level } from "../lib/level";
import { messageText, type ServerEvent, type Who } from "../lib/protocol";
import { type AppState, initialState, type LocalEvent, reduce } from "../lib/store";
import { type Desktop, EMPTY, type Lang, type Point } from "./desktop";
import { asksFirst, type Job, JOB_NAMES, type JobName, JOBS, type Step, understand } from "./script";

type Event = ServerEvent | LocalEvent;

/** Where the visitor is; the page around the demo explains it in its own language. */
export type Moment =
  | "ready" | "arm" | "working" | "approve" | "countdown" | "done" | "refused" | "stopped" | "ended" | "unknown";

/** What the page around the demo is told. */
export interface Host {
  moment: (moment: Moment) => void;
  armed: (armed: boolean) => void;
  /** `glide` is how long the pointer takes; `click` whether it presses as it gets there. */
  desktop: (desktop: Desktop, glide: number, click: boolean) => void;
  /** Whether it plays by itself. */
  tour: (state: Tour) => void;
  /** While it does: what stands in the message box, and which button of the approval is pressed. */
  type: (text: string) => void;
  press: (allow: boolean) => void;
}
export type Tour = "playing" | "held" | "off";

const TIMING = { glide: 700, settle: 650, word: 70, countdown: 3000, answer: 30_000 };
/** When it plays by itself. `gap` is longer than the message box stays locked after an action. */
const TOUR = { letter: 26, send: 450, arm: 700, read: 2600, press: 450, gap: 2800, again: 3000 };
const SLICE = 100;

const SAY = {
  hello: {
    vi: "Chào bạn, đây là bản mô phỏng. Hãy chọn một gợi ý, hoặc gõ vào đây.",
    en: "Hello, this is a simulation. Pick a suggestion, or type here.",
  },
  arm: {
    vi: "Điều khiển đang tắt nên mình chỉ xem được. Hãy bật “Cho phép điều khiển” nhé.",
    en: "Control is off, so I can only watch. Please turn on “Allow control”.",
  },
  unknown: {
    vi: "Bản mô phỏng này chỉ biết các việc trong phần gợi ý.",
    en: "This simulation knows only the tasks in the suggestions.",
  },
  stop: { vi: "Mình dừng rồi.", en: "I have stopped." },
  noMic: {
    vi: "Bản mô phỏng không dùng micro. Hãy gõ hoặc chọn một gợi ý.",
    en: "The simulation uses no microphone. Type, or pick a suggestion.",
  },
  noSound: { vi: "Bản mô phỏng không phát tiếng.", en: "The simulation plays no sound." },
} satisfies Record<string, Record<Lang, string>>;

/** Thrown inside a job that something else has ended. */
class Ended extends Error {}

export class PlaygroundSession {
  private snapshot: { state: AppState; screen: null } = { state: initialState, screen: null };
  private readonly listeners = new Set<() => void>();
  private desktop: Desktop = EMPTY;
  private run = 0; // changes whenever what is under way must end
  private calls = 0;
  private speakingUntil = 0;
  private pending: JobName | null = null;
  private answer: ((allow: boolean) => void) | null = null;
  private task: Promise<void> = Promise.resolve(); // what it says or does now
  private working = false;
  private tours = 0; // changes whenever a tour must end
  private tour: Tour = "off";

  constructor(
    private readonly lang: Lang,
    private readonly host: Host,
    private readonly picture: (desktop: Desktop) => Promise<Blob | null>,
  ) {
    this.apply({ type: "level", level: "needed" }, { type: "served", on: true }, { type: "speaker", on: false });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start = (options?: { mic: boolean }) => (this.task = this.open(options));

  private async open(options?: { mic: boolean }) {
    const run = this.begin();
    this.pending = null;
    this.apply({ type: "starting", mic: false });
    try {
      await this.wait(run, 700);
      this.apply({ type: "status", state: "connected", detail: "" }, { type: "screen", watching: true, many: false });
      if (options?.mic) this.apply({ type: "mic", on: false, problem: SAY.noMic[this.lang] });
      if (this.state.level === "full") this.arm();
      this.host.moment("ready");
      await this.say(run, "model", SAY.hello[this.lang]);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  end = () => {
    this.begin();
    this.pending = null;
    this.apply({ type: "ended", detail: "" });
    this.host.armed(false);
    this.host.moment("ended");
  };

  arm = () => {
    if (this.state.phase !== "live") return;
    this.apply({ type: "armed", value: true });
    this.host.armed(true);
    const job = this.pending;
    this.pending = null;
    if (job) this.task = this.work(job);
  };

  stop = (_by?: string) => {
    this.begin();
    this.pending = null;
    if (this.state.armed) this.host.moment("stopped");
    this.apply({ type: "stop_clicked" }, { type: "acting", value: false }, { type: "turn_complete" });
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
    this.answer?.(allow);
  };

  sendText = (draft: string) => {
    const text = messageText(draft);
    if (!text || this.state.phase !== "live") return false;
    if (this.state.confirm || this.state.acting) {
      this.apply({ type: "sending", text }, { type: "text_refused", reason: "busy" });
      return true;
    }
    this.hear(text);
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

  /** One of the suggestions. It may cut short what is under way. */
  pick = async (job: JobName) => {
    if (this.state.confirm) return;
    if (this.state.phase !== "live") void this.start();
    while (this.state.phase === "starting") await new Promise((done) => setTimeout(done, 50));
    if (this.state.phase !== "live") return;
    this.hear(JOBS[job].ask[this.lang]);
    await (this.task = this.work(job));
  };

  /** Plays by itself, from where it was held or from the start. */
  play = () => {
    if (this.tour === "off") void this.guide();
    else this.setTour("playing");
  };
  hold = () => {
    if (this.tour !== "off") this.setTour("held");
  };
  /** The visitor does something: from here on it is theirs. An approval that is open stays, for them to answer. */
  takeOver = () => {
    if (this.tour === "off") return;
    this.tours++;
    this.setTour("off");
    this.host.type("");
    const { confirm } = this.state;
    if (confirm) return this.host.moment(confirm.decision === "countdown" ? "countdown" : "approve");
    if (this.working) {
      this.begin();
      this.pending = null;
      this.apply({ type: "acting", value: false }, { type: "turn_complete" });
    }
    this.host.moment("ready");
  };

  setMic = (on: boolean) => this.apply({ type: "mic", on: false, problem: on ? SAY.noMic[this.lang] : undefined });
  setSpeaker = (on: boolean) => this.apply({ type: "speaker", on: false, problem: on ? SAY.noSound[this.lang] : undefined });
  setLevel = async (level: Level) => this.apply({ type: "level", level });
  pause = () => {
    this.begin();
    this.apply({ type: "armed", value: false });
    this.host.armed(false);
  };
  resume = () => this.arm();
  stopSharing = () => {};
  loadKey = async (): Promise<void> => {};
  micLevel = () => 0;
  outLevel = () => (Date.now() < this.speakingUntil ? 0.09 * (1 + Math.sin(Date.now() / 130)) + 0.02 : 0);

  private get state() {
    return this.snapshot.state;
  }

  private setTour(tour: Tour) {
    this.tour = tour;
    this.host.tour(tour);
  }

  /** Every job in turn, again and again: typed, sent, and approved or refused as a user would. */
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
        await nap(TOUR.send);
        for (const name of JOB_NAMES) {
          const text = JOBS[name].ask[this.lang];
          for (let i = 1; i <= text.length; i++) {
            this.host.type(text.slice(0, i));
            await nap(TOUR.letter);
          }
          await nap(TOUR.send);
          this.hear(text);
          await (this.task = this.work(name));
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

  private async answerSelf(id: string, allow: boolean) {
    const tour = this.tours;
    try {
      await this.rest(tour, TOUR.read);
      this.host.press(allow);
      await this.rest(tour, TOUR.press);
      this.confirm(id, allow);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  private hear(text: string) {
    this.begin();
    this.apply(
      { type: "acting", value: false },
      { type: "turn_complete" },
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
        return await this.say(run, "model", SAY.arm[this.lang]);
      }
      this.host.moment("working");
      await this.say(run, "model", job.begin[this.lang]);
      for (const step of job.steps) {
        if (!(await this.act(run, step))) {
          this.host.moment("refused");
          return await this.say(run, "model", job.refused[this.lang]);
        }
      }
      this.host.moment("done");
      await this.say(run, "model", (typeof job.done === "function" ? job.done(this.desktop) : job.done)[this.lang]);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    } finally {
      if (run === this.run) this.working = false;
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
      this.host.moment("approve");
      const request = { type: "confirm_request", id, name, args, code: "7", voice: false } as const;
      this.apply(picture === undefined ? request : { ...request, picture });
      // By itself it allows everything but deleting, to show both answers.
      if (this.tour !== "off") void this.answerSelf(id, !(args.keys as string[] | undefined)?.includes("delete"));
      const allowed = await this.wait(run, TIMING.answer, true);
      this.answer = null;
      if (!allowed) {
        done({ error: "user did not approve" });
        return false;
      }
      this.host.moment("countdown");
      await this.wait(run, TIMING.countdown);
      this.apply({ type: "confirm_done", id });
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
      await this.say(this.run, "model", text);
    } catch (error) {
      if (!(error instanceof Ended)) throw error;
    }
  }

  /** Word by word, as a voice would. */
  private async say(run: number, who: Who, text: string) {
    for (const word of text.split(/(?<= )/)) {
      this.speakingUntil = Date.now() + TIMING.word * 4;
      this.apply({ type: "transcript", who, text: word });
      await this.wait(run, TIMING.word);
    }
    this.apply({ type: "turn_complete" });
    await this.wait(run, 350);
  }

  private begin() {
    this.working = false;
    this.answer = null;
    return ++this.run;
  }
  private check(run: number) {
    if (run !== this.run) throw new Ended();
  }
  private async wait(run: number, ms: number, asking = false): Promise<boolean> {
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
  private sleep(ms: number, asking = false): Promise<boolean> {
    return new Promise((resolve) => {
      let left = ms;
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        const held = this.tour === "held";
        if (left <= 0 && !held) return resolve(false);
        const slice = held ? SLICE : Math.min(left, SLICE);
        timer = setTimeout(() => {
          if (!held) left -= slice;
          tick();
        }, slice);
      };
      tick();
      if (!asking) return;
      this.answer = (allow) => {
        clearTimeout(timer);
        resolve(allow);
      };
    });
  }

  private apply(...events: Event[]) {
    this.snapshot = { ...this.snapshot, state: events.reduce(reduce, this.snapshot.state) };
    this.listeners.forEach((listener) => listener());
  }
}
