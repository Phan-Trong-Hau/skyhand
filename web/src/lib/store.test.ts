import { describe, expect, it } from "vitest";
import { type AppState, initialState, type LocalEvent, reduce } from "./store";
import type { ServerEvent } from "./protocol";

const run = (events: (ServerEvent | LocalEvent)[], from: AppState = initialState) =>
  events.reduce(reduce, from);
const say = (who: "user" | "model", text: string): ServerEvent => ({ type: "transcript", who, text });
const request: ServerEvent = {
  type: "confirm_request",
  id: "c1",
  name: "press_keys",
  args: { keys: ["enter"] },
  code: "5",
  voice: true,
};
const closed = (allowed: boolean): ServerEvent => ({ type: "confirm_closed", id: "c1", allowed });
const action = (id: string): ServerEvent => ({
  type: "action",
  id,
  name: "click",
  args: {},
  result: { ok: true },
});

describe("transcript", () => {
  it("merges deltas of the open line of each speaker", () => {
    const state = run([say("user", "xin "), say("model", "chào"), say("user", "chào")]);
    expect(state.lines).toEqual([
      { who: "user", text: "xin chào", done: false },
      { who: "model", text: "chào", done: false },
    ]);
  });

  it("closes lines on turn_complete", () => {
    const state = run([say("user", "a"), { type: "turn_complete" }, say("user", "b")]);
    expect(state.lines).toEqual([
      { who: "user", text: "a", done: true },
      { who: "user", text: "b", done: false },
    ]);
  });

  it("closes the model line when interrupted", () => {
    const state = run([say("model", "a"), { type: "interrupted" }, say("model", "b")]);
    expect(state.lines.map((l) => l.text)).toEqual(["a", "b"]);
  });

  it("keeps the last 200 lines and 50 actions", () => {
    const events: ServerEvent[] = [];
    for (let i = 0; i < 260; i++) events.push(say("user", `${i}`), { type: "turn_complete" });
    for (let i = 0; i < 60; i++) events.push(action(`${i}`));
    const state = run(events);
    expect(state.lines).toHaveLength(200);
    expect(state.lines[0]?.text).toBe("60");
    expect(state.dropped).toBe(60);
    expect(state.actions).toHaveLength(50);
    expect(state.actions[0]?.id).toBe("10");
    expect(typeof state.actions[0]?.at).toBe("number");
  });
});

describe("confirmation", () => {
  it("opens pending", () => {
    expect(run([request]).confirm).toEqual({
      id: "c1",
      name: "press_keys",
      args: { keys: ["enter"] },
      code: "5",
      voice: true,
      repeat: false,
      decision: "pending",
    });
    expect(run([{ ...request, voice: false }]).confirm?.voice).toBe(false);
  });

  it("follows what the server says of voice approval", () => {
    const voice = (state: "off" | "repeat", id = "c1"): ServerEvent => ({ type: "confirm_voice", id, state });
    expect(run([request, voice("repeat")]).confirm).toMatchObject({ voice: true, repeat: true });
    expect(run([request, voice("repeat"), voice("off")]).confirm).toMatchObject({
      voice: false,
      repeat: false,
    });
    expect(run([request, voice("off", "x")]).confirm?.voice).toBe(true);
    expect(run([voice("off")]).confirm).toBeNull();
    expect(run([request, voice("repeat"), { ...request, id: "c2" }]).confirm?.repeat).toBe(false);
  });

  it("closes without a countdown on voice approval", () => {
    expect(run([request, closed(true)]).confirm).toBeNull();
  });

  it("counts down only after the user's own click, until the action", () => {
    const clicked = run([request, { type: "allow_clicked", id: "c1" }, closed(true)]);
    expect(clicked.confirm?.decision).toBe("countdown");
    expect(run([action("c1")], clicked).confirm).toBeNull();
    expect(run([action("other")], clicked).confirm?.decision).toBe("countdown");
  });

  it.each([
    ["refusal", closed(false)],
    ["disarm", { type: "armed", value: false } as ServerEvent],
    ["local stop", { type: "stop_clicked" } as LocalEvent],
    ["end", { type: "ended", detail: "" } as LocalEvent],
  ])("is dropped on %s during the countdown", (_, event) => {
    const clicked = run([request, { type: "allow_clicked", id: "c1" }]);
    expect(run([event], clicked).confirm).toBeNull();
  });

  it("ignores ids that are not open", () => {
    expect(run([request, { type: "allow_clicked", id: "x" }]).confirm?.decision).toBe("pending");
    expect(run([request, { type: "confirm_closed", id: "x", allowed: false }]).confirm).not.toBeNull();
  });
});

describe("session", () => {
  it("knows whether an action is under way, and that none is once the session has ended", () => {
    const acting = reduce(initialState, { type: "acting", value: true });
    expect(acting.acting).toBe(true);
    expect(reduce(acting, { type: "acting", value: false }).acting).toBe(false);
    expect(reduce(acting, { type: "ended", detail: "" }).acting).toBe(false);
  });

  it("goes live on the first status, records status and armed", () => {
    const state = run([
      { type: "starting" },
      { type: "status", state: "connecting", detail: "" },
      { type: "armed", value: true },
    ]);
    expect(state).toMatchObject({ phase: "live", status: "connecting", armed: true });
  });

  it("ends disarmed, keeping the history", () => {
    const state = run([{ type: "starting" }, say("user", "a"), { type: "armed", value: true },
      { type: "ended", detail: "Đã mất kết nối" }]);
    expect(state).toMatchObject({ phase: "ended", armed: false, detail: "Đã mất kết nối" });
    expect(state.lines).toHaveLength(1);
  });

  it("notes that the history is no longer saved, beside any other warning", () => {
    const state = run([{ type: "warning", warning: "cũ" }, { type: "warning", code: "history" }]);
    expect(state).toMatchObject({ warning: "cũ", unsaved: true, keysRefused: false });
    expect(run([{ type: "warning", code: "windows" }])).toMatchObject({ unsaved: false, keysRefused: true });
    const changed = run([{ type: "warning", code: "monitors" }]);
    expect(changed).toMatchObject({ keysRefused: false, unsaved: false });
    expect(changed.armProblem?.text).toMatch(/plugged in/);
    expect(run([{ type: "warning", code: "lock" }])).toMatchObject({ keysRefused: false, lockUnseen: true });
  });

  it("forgets the missing STOP button with the session", () => {
    const events: ServerEvent[] = [{ type: "stop_button", shown: false }];
    expect(run(events).stopMissing).toBe(true);
    expect(run([...events, { type: "ended", detail: "" }]).stopMissing).toBe(false);
  });

  it("keeps the speaker setting, but not the microphone's", () => {
    const events: LocalEvent[] = [{ type: "speaker", on: false }, { type: "mic", on: false }];
    expect(run([...events, { type: "starting" }])).toMatchObject({ speaker: false, mic: true });
    expect(run([...events, { type: "failed", warning: "" }])).toMatchObject({ speaker: false });
    expect(run([{ type: "starting", mic: false }]).mic).toBe(false);
  });

  it("starts afresh", () => {
    const state = run([say("user", "a"), { type: "starting" }]);
    expect(state).toEqual({ ...initialState, phase: "starting" });
  });
});

describe("typed messages", () => {
  const send = (text: string): LocalEvent => ({ type: "sending", text });
  const refused = (reason: "busy" | "echo"): ServerEvent => ({ type: "text_refused", reason });

  const echoed = (text: string): ServerEvent => ({ type: "transcript", who: "user", text, typed: true });

  it("is accepted on the line the server flags as typed, never on matching words", () => {
    expect(run([send("mở tệp"), say("model", "mở tệp"), say("user", "mở tệp")]).typed?.state).toBe("sending");
    const state = run([send("mở tệp"), { type: "turn_complete" }, echoed("mở tệp")]);
    expect(state.typed?.state).toBe("accepted");
    expect(state.lines).toHaveLength(1);
  });

  it("says why it was refused, until the next one", () => {
    const busy = run([send("a"), refused("busy")]);
    expect(busy.typed).toEqual({ text: "a", state: "refused" });
    expect(busy.refusal?.text).toMatch(/Not sent/);
    expect(busy.lines).toHaveLength(0);
    const echo = run([send("a"), refused("echo")]);
    expect(echo.refusal?.text).toMatch(/Not sent/);
    expect(echo.refusal?.text).not.toBe(busy.refusal?.text);
    expect(run([send("b")], busy).refusal).toBeNull();
  });

  it("keeps an unread refusal and a microphone problem apart", () => {
    const problem: LocalEvent = { type: "mic", on: false, problem: "Không tìm thấy micro." };
    const both = run([send("a"), refused("busy"), problem]);
    expect(both.refusal?.text).toMatch(/Not sent/);
    expect(both.micProblem?.text).toMatch(/micro/);
    const on = run([{ type: "mic", on: true }], both);
    expect(on.micProblem).toBeNull();
    expect(on.refusal).toBe(both.refusal);
    expect(run([send("b")], both)).toMatchObject({ refusal: null, micProblem: both.micProblem });
  });

  it("makes every notice a new one, even with the same words", () => {
    const first = run([send("a"), refused("busy")]);
    expect(run([refused("busy")], first).refusal).not.toBe(first.refusal);
    const failed: LocalEvent = { type: "failed", warning: "Thiếu mã" };
    expect(run([failed]).failures).not.toBe(run([failed, failed]).failures);
  });

  it("is not left hanging when the session ends", () => {
    expect(run([send("a"), { type: "ended", detail: "" }]).typed?.state).toBe("refused");
    expect(run([send("a"), echoed("a"), { type: "ended", detail: "" }]).typed?.state).toBe("accepted");
  });
});

describe("what outlives a session", () => {
  it("is the level, the speaker and a shared screen", () => {
    const events: LocalEvent[] = [{ type: "sharing", on: true }, { type: "speaker", on: false }];
    const before = events.reduce(reduce, reduce(initialState, { type: "level", level: "full" }));
    const kept = { level: "full", sharing: true, speaker: false };
    for (const event of [
      { type: "starting" },
      { type: "ended", detail: "" },
      { type: "failed", warning: "x" },
    ] satisfies LocalEvent[]) {
      expect(reduce(before, event)).toMatchObject(kept);
    }
  });
});

describe("the sheet", () => {
  const ask: LocalEvent = {
    type: "confirm_request", id: "a", name: "click", args: {}, code: "5", voice: true,
  };
  it("stays through the wait after Allow, and goes when that is over", () => {
    const waiting = [
      ask,
      { type: "allow_clicked", id: "a" } as const,
      { type: "confirm_closed", id: "a", allowed: true } as const,
    ].reduce(reduce, initialState);
    expect(waiting.confirm?.decision).toBe("countdown");
    expect(reduce(waiting, { type: "confirm_done", id: "b" }).confirm).not.toBeNull();
    expect(reduce(waiting, { type: "confirm_done", id: "a" }).confirm).toBeNull();
  });
});
