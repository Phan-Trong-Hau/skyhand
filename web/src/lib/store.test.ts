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

  it("leaves the state alone for events that have no UI yet", () => {
    const before = run([say("user", "a"), { type: "warning", warning: "cũ" }]);
    expect(run([{ type: "warning", code: "history" }, { type: "text_refused", reason: "busy" }], before)).toBe(before);
  });

  it("starts afresh", () => {
    const state = run([say("user", "a"), { type: "starting" }]);
    expect(state).toEqual({ ...initialState, phase: "starting" });
  });
});
