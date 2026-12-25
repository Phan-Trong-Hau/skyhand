import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Level } from "../lib/level";
import { type Desktop, EMPTY } from "./desktop";
import { understand } from "./script";
import { type Moment, PlaygroundSession } from "./session";

let desktop: Desktop;
let moments: Moment[];
let armed: boolean;
let session: PlaygroundSession;
const state = () => session.getSnapshot().state;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function open(level: Level = "needed", control = true) {
  await session.setLevel(level);
  void session.start({ mic: false });
  await pass(4000);
  if (control) session.arm();
}

beforeEach(() => {
  vi.useFakeTimers();
  [desktop, moments, armed] = [EMPTY, [], false];
  session = new PlaygroundSession(
    "vi",
    { moment: (m) => moments.push(m), armed: (on) => (armed = on), desktop: (d) => (desktop = d) },
    async () => new Blob(["picture"]),
  );
});
afterEach(() => void vi.useRealTimers());

it("does a job after the user allowed what has to be asked", async () => {
  await open();
  void session.pick("search");
  await pass(8000);
  expect(state().confirm).toMatchObject({ name: "press_keys", args: { keys: ["enter"] }, voice: false });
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

it("uses no microphone and no sound, and says so", async () => {
  void session.start({ mic: true });
  await pass(3000);
  expect(state().mic).toBe(false);
  expect(state().micProblem!.text).toContain("mô phỏng");
  session.setSpeaker(true);
  expect(state().speaker).toBe(false);
});

it.each([
  ["Dừng lại!", "stop"], ["stop", "stop"], ["dùng chuột đi", null], ["Tìm phở giúp mình", "search"],
  ["xoá ghi chú cũ", "remove"], ["Delete the note", "remove"], ["gõ xin chào", "write"], ["mấy giờ rồi?", null],
])("understands %s", (text, job) => {
  expect(understand(text)).toBe(job);
});

it("speaks only English on the English page", async () => {
  const said: string[] = [];
  const english = new PlaygroundSession("en", { moment: () => {}, armed: () => {}, desktop: () => {} }, async () => null);
  english.subscribe(() => said.push(JSON.stringify(english.getSnapshot().state)));
  void english.start({ mic: true });
  await pass(4000);
  english.setSpeaker(true);
  void english.pick("write");
  await pass(10_000);
  english.sendText("what time is it?");
  await pass(10_000);
  expect(said.join()).toContain("Allow control");
  expect(said.join()).toContain("uses no microphone");
  expect(said.join()).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i);
});
