import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Level } from "../lib/level";
import { type Desktop, EMPTY } from "./desktop";
import { JOB_NAMES, JOBS, understand } from "./script";
import { type Caption, type Host, type Moment, PlaygroundSession, type Tour } from "./session";
import type { Reader } from "./voice";

let desktop: Desktop;
let moments: Moment[];
let armed: boolean;
let tour: Tour;
let captions: (Caption | null)[];
let session: PlaygroundSession;
const state = () => session.getSnapshot().state;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function open(level: Level = "needed", control = true) {
  await session.setLevel(level);
  void session.start({ mic: false });
  await pass(4000);
  if (control) session.arm();
}

const silent: Host = { moment() {}, armed() {}, desktop() {}, tour() {}, caption() {}, speaker() {} };
const heard = () => state().lines.filter(({ who }) => who === "user").map(({ text }) => text);
const spoken = (who: string) => captions.filter((c) => c?.who === who && !c.live).map((c) => c!.text);

beforeEach(() => {
  vi.useFakeTimers();
  [desktop, moments, armed, tour, captions] = [EMPTY, [], false, "off", []];
  session = new PlaygroundSession(
    "vi",
    { moment: (m) => moments.push(m), armed: (on) => (armed = on), desktop: (d) => (desktop = d),
      tour: (now) => (tour = now), caption: (caption) => captions.push(caption), speaker() {} },
    async () => new Blob(["picture"]),
  );
});
afterEach(() => void vi.useRealTimers());

it("does a job after the user allowed what has to be asked", async () => {
  await open();
  void session.pick("search");
  await pass(8000);
  expect(state().confirm).toMatchObject({ name: "press_keys", args: { keys: ["enter"] }, voice: true });
  expect(desktop).toMatchObject({ app: "browser", query: "công thức phở bò", results: false });
  session.confirm(state().confirm!.id, true);
  await pass(2900);
  expect(desktop.results).toBe(false); // the app waits three seconds too
  await pass(1000);
  expect(desktop.results).toBe(true);
  await pass(5000);
  expect(moments.at(-1)).toBe("done");
  expect(state().actions.map(({ name }) => name)).toEqual(["click", "click", "type_text", "press_keys"]);
});

it("leaves things alone when the user refuses, or does not answer", async () => {
  await open();
  for (const answer of [() => session.confirm(state().confirm!.id, false), () => pass(30_000)]) {
    void session.pick("remove");
    await pass(8000);
    expect(state().confirm).not.toBeNull();
    await answer();
    await pass(6000);
    expect(state().confirm).toBeNull();
    expect(desktop.old).toBe("selected");
    expect(state().actions.at(-1)!.result).toEqual({ error: "user did not approve" });
    expect(moments.at(-1)).toBe("refused");
  }
});

it("only watches while control is off, and goes on when it is turned on", async () => {
  await open("needed", false);
  void session.pick("write");
  await pass(10_000);
  expect(moments.at(-1)).toBe("arm");
  expect(desktop).toEqual(EMPTY);
  session.arm();
  await pass(8000);
  expect(desktop.note).toBe("Xin chào! Hôm nay trời đẹp quá.");
});

it.each([1500, 3000, 8000])("STOP after %i ms ends everything at once", async (after) => {
  await open();
  void session.pick("write");
  await pass(after);
  session.stop();
  const then = desktop;
  expect(armed).toBe(false);
  expect(state()).toMatchObject({ armed: false, acting: false, confirm: null });
  await pass(60_000);
  expect(desktop).toEqual(then);
  expect(moments.at(-1)).toBe("stopped");
});

it("turns control on by itself only at the full level, and then asks nothing", async () => {
  await open("needed", false);
  expect(state().armed).toBe(false);
  session.end();
  await open("full", false);
  expect(state().armed).toBe(true);
  void session.pick("remove");
  await pass(15_000);
  expect(desktop.old).toBe("deleted");
  expect(moments).not.toContain("approve");
});

it("has a suggestion spoken, word by word, with the microphone on only meanwhile", async () => {
  await open();
  expect(state().mic).toBe(false);
  void session.pick("open");
  await pass(1200);
  expect(state().mic).toBe(true);
  expect(session.micLevel()).toBeGreaterThan(0);
  expect(captions.at(-1)).toMatchObject({ who: "user", live: true });
  expect(JOBS.open.ask.vi.startsWith(captions.at(-1)!.text)).toBe(true);
  expect(heard()).toEqual([captions.at(-1)!.text]);
  expect(desktop).toEqual(EMPTY);
  await pass(9000);
  expect(heard()).toEqual([JOBS.open.ask.vi]);
  expect(state().typed).toBeNull();
  expect(spoken("model").at(-1)).toBe(JOBS.open.done.vi);
  expect(state().mic).toBe(false);
  expect(session.micLevel()).toBe(0);
});

it("plays another spoken example at each press of the microphone, which can also cut it short", async () => {
  await open();
  session.setMic(true);
  await pass(1200);
  session.setMic(false);
  expect(state().mic).toBe(false);
  await pass(20_000);
  expect(desktop).toEqual(EMPTY);
  session.setMic(true);
  await pass(12_000);
  expect(heard().at(-1)).toBe(JOBS.open.ask.vi);
  expect(desktop.app).toBe("browser");
});

it("lets the words approve at once, and only while the request is open", async () => {
  await open();
  void session.pick("search");
  while (!state().confirm) await pass(200);
  session.sayAllow();
  session.sayAllow();
  await pass(1600);
  expect(heard().at(-1)).toBe("Cho phép 7");
  expect(state().confirm).toBeNull();
  expect(desktop.results).toBe(true);
  expect(moments).not.toContain("countdown");
  await pass(6000);
  void session.pick("remove");
  while (!state().confirm) await pass(200);
  session.sayAllow();
  await pass(300);
  session.confirm(state().confirm!.id, false);
  await pass(8000);
  expect(desktop.old).toBe("selected");
  expect(state().actions.filter(({ name }) => name === "press_keys")).toHaveLength(2);
});

it("needs the button for what was typed", async () => {
  await open();
  session.sendText("xoá ghi chú cũ");
  while (!state().confirm) await pass(200);
  expect(state()).toMatchObject({ mic: false, confirm: { voice: false } });
  session.sayAllow();
  await pass(3000);
  expect(state().confirm).not.toBeNull();
});

it("reads the answers out only when asked to, and stops at once", async () => {
  const read: string[] = [];
  let end = () => {};
  let ready = false;
  const reader: Reader = {
    ready: () => ready,
    read: (text) => (read.push(text), new Promise((done) => (end = done))),
    quiet: () => end(),
  };
  const switched: boolean[] = [];
  session = new PlaygroundSession("vi", { ...silent, speaker: (on) => switched.push(on) }, async () => null, reader);
  session.setSpeaker(true);
  expect(state()).toMatchObject({ speaker: false, speakerProblem: { text: expect.stringContaining("giọng đọc") } });
  ready = true;
  await open();
  expect(read).toEqual([]);
  session.setSpeaker(true);
  expect(switched).toEqual([false, true]);
  void session.pick("open");
  await pass(6000);
  expect(read).toEqual([JOBS.open.begin.vi]); // it waits for the voice
  expect(session.outLevel()).toBeGreaterThan(0);
  expect(desktop).toEqual(EMPTY);
  end();
  await pass(4000);
  expect(read).toEqual([JOBS.open.begin.vi, JOBS.open.done.vi]);
  session.stop();
  await pass(500);
  expect(session.outLevel()).toBe(0);
});

it.each([
  ["Dừng lại!", "stop"], ["stop", "stop"], ["dùng chuột đi", null], ["Tìm phở giúp mình", "search"],
  ["xoá ghi chú cũ", "remove"], ["Delete the note", "remove"], ["gõ xin chào", "write"], ["mấy giờ rồi?", null],
])("understands %s", (text, job) => {
  expect(understand(text)).toBe(job);
});

it.each(JOB_NAMES)("understands its own suggestion, %s", (name) => {
  for (const lang of ["en", "vi"] as const) {
    expect(understand(JOBS[name].label[lang])).toBe(name);
    expect(understand(JOBS[name].ask[lang])).toBe(name);
  }
});

it("scrolls the page without asking", async () => {
  await open();
  void session.pick("scroll");
  await pass(8000);
  expect(desktop).toMatchObject({ app: "browser", scroll: 240 });
  expect(moments).not.toContain("approve");
});

it("asks before it types several lines", async () => {
  await open();
  void session.pick("remind");
  await pass(10_000);
  expect(state().confirm).toMatchObject({ name: "type_text" });
  expect(desktop.note).toBeNull();
});

it("says what is on the screen, also while control is off", async () => {
  await open("needed", false);
  void session.pick("look");
  await pass(8000);
  expect(state().lines.at(-1)!.text).toContain("Chưa có ứng dụng nào mở");
  session.arm();
  void session.pick("search");
  await pass(6000);
  void session.pick("look"); // cuts the search short
  await pass(8000);
  expect(state().lines.at(-1)!.text).toMatch(/Trình duyệt đang mở/);
  expect(state().acting).toBe(false);
});

it("plays every job by itself, allows and refuses, and starts again", async () => {
  void session.start();
  session.play();
  await pass(6000);
  expect(state().mic).toBe(true);
  await pass(200_000);
  const said = spoken("user");
  const answers = ["Cho phép 7", "Không"];
  expect(said.filter((text) => !answers.includes(text)).slice(0, 7)).toEqual(JOB_NAMES.map((name) => JOBS[name].ask.vi));
  expect(said.filter((text) => answers.includes(text)).slice(0, 4)).toEqual(["Cho phép 7", "Cho phép 7", "Cho phép 7", "Không"]);
  expect(moments.filter((moment) => moment === "ready").length).toBeGreaterThan(1);
  expect(tour).toBe("playing");
});

it("stands still while it is held", async () => {
  session.play();
  await pass(9000);
  session.hold();
  await pass(1000);
  const [then, words] = [desktop, state().lines];
  await pass(90_000);
  expect([desktop, state().lines]).toEqual([then, words]);
  session.play();
  await pass(12_000);
  expect(state().lines).not.toEqual(words);
});

it("is the visitor's from the first touch, with the approval still open", async () => {
  session.play();
  while (!state().confirm) await pass(200);
  session.takeOver();
  expect(tour).toBe("off");
  await pass(10_000);
  expect(state().confirm).not.toBeNull();
  expect(spoken("user")).toEqual([JOBS.write.ask.vi]);
  session.confirm(state().confirm!.id, true);
  await pass(8000);
  expect(desktop.saved).toBe(true);
  const { lines } = state();
  await pass(60_000);
  expect(state().lines).toEqual(lines);
});

it.each([4000, 6500, 9000, 10_500])("does nothing more by itself after a touch at %i ms", async (after) => {
  session.play();
  await pass(after);
  session.takeOver();
  const then = desktop;
  await pass(60_000);
  expect(desktop).toEqual(then);
  expect(captions.at(-1)?.live).not.toBe(true);
  expect(state()).toMatchObject({ phase: "live", mic: false, acting: false, confirm: null });
  void session.pick("open");
  if (!armed) session.arm();
  await pass(9000);
  expect(desktop.app).toBe("browser");
});

it("speaks only English on the English page", async () => {
  const said: string[] = [];
  const english = new PlaygroundSession("en", silent, async () => null);
  english.subscribe(() => said.push(JSON.stringify(english.getSnapshot().state)));
  void english.start({ mic: true });
  await pass(4000);
  english.setSpeaker(true);
  void english.pick("write");
  await pass(10_000);
  english.sendText("what time is it?");
  await pass(10_000);
  expect(said.join()).toContain("turn on the switch");
  expect(said.join()).toContain("no English voice");
  expect(said.join()).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i);
});
