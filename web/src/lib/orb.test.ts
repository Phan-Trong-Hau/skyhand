import { expect, test } from "vitest";
import { orbMode } from "./orb";
import { type AppState, initialState } from "./store";

const live: AppState = { ...initialState, phase: "live", status: "connected" };
const action = { id: "1", name: "click", args: {}, result: { ok: true as const }, at: 10_000 };
const confirm = {
  id: "1",
  name: "press_keys",
  args: {},
  code: "7",
  voice: true,
  repeat: false,
  decision: "pending" as const,
};

test.each<[string, AppState, number, string]>([
  ["idle", initialState, 0, "idle"],
  ["starting", { ...initialState, phase: "starting" }, 0, "connecting"],
  ["reconnecting", { ...live, status: "reconnecting" }, 0, "connecting"],
  ["quiet", live, 0, "listening"],
  ["model audio just played", live, 10_000, "speaking"],
  ["fresh action", { ...live, actions: [action] }, 10_000, "acting"],
  ["old action", { ...live, actions: [{ ...action, at: 1 }] }, 0, "listening"],
  ["open request", { ...live, actions: [action], confirm }, 10_000, "waiting"],
  ["ended by the user", { ...live, phase: "ended" }, 10_000, "idle"],
  ["ended by an error", { ...live, phase: "ended", status: "error" }, 0, "error"],
  ["screen sharing ended", { ...live, phase: "ended", detail: "Đã ngừng" }, 0, "idle"],
])("%s", (_name, state, heardAt, mode) => {
  expect(orbMode(state, heardAt, 10_100)).toBe(mode);
});
