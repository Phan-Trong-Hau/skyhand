// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Entry } from "../lib/history";
import { TraceView } from "./TraceView";

const ENTRIES: Entry[] = [
  { at: 2000, kind: "user", text: "<b>open</b> the notes" },
  { at: 9000, kind: "control", on: false, by: "esc", acting: false },
];
const CALL = {
  id: "a",
  turn: 1,
  name: "click",
  args: { x: 5, y: 6 },
  risky: true,
  approval: "voice",
  wait_ms: 10,
  approval_ms: 4000,
  act_ms: 300,
  look_ms: 500,
  total_ms: 4900,
  result: { ok: true },
  told: { sent: true, screen_changed: true, untrusted_title: "<img src=x>\u202e" },
  picture_bytes: 2048,
  withdrawn: false,
};
const TRACE = [
  { at: 1, kind: "connect", data: { provider: "gemini", model: "gemini-4-live", app: "0.1.0", level: "needed", language: "en", resumed: false, instruction: "You are Skyhand.", tools: ["click", { name: "drag" }] } },
  { at: 1.4, kind: "connected", data: { ms: 400 } },
  { at: 3, kind: "note", data: { text: "[skyhand] Control is on." } },
  { at: 8, kind: "call", data: CALL },
  { at: 8.5, kind: "turn", data: { n: 1, first_ms: 900, audio_in_ms: 0, audio_out_ms: 1200, frames: 2, frame_bytes: 4096, end: "interrupted" } },
  { at: 8.6, kind: "usage", data: { turn: 1, prompt: 1200, prompt_by: { audio: 200, image: 1000 }, response: 30 } },
  { at: 10, kind: "lost", data: { detail: "APIError 1011", fatal: true } },
];
let status = 200;
let trace: unknown = TRACE;

async function show(entries: Entry[] | undefined = ENTRIES) {
  const view = render(<TraceView id={3} entries={entries} />);
  await act(async () => {});
  return view;
}
const items = () => screen.getAllByRole("listitem").map((item) => item.textContent!);
const folds = (container: HTMLElement) => [...container.querySelectorAll("details")];

beforeEach(() => {
  [status, trace] = [200, TRACE];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: 3, trace }), { status })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("what was said and what was recorded stand in one line of time, as plain text", async () => {
  const { container } = await show();
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("/api/sessions/3/trace");
  const text = screen.getByRole("group", { name: "Trace of the session" }).textContent!;
  expect(text).toMatch(
    /Connecting.*gemini-4-live.*“When needed”.*English.*Skyhand 0\.1\.0.*Connected · 0\.4 s.*You<b>open<\/b>.*Note from Skyhand.*Control is on.*Click · Sent.*Turn 1.*interrupted · first response after 0\.9 s · 1\.2 s of speech received · 2 pictures sent \(4 KB\).*in: 1,200 \(audio 200, image 1,000\).*Control off.*Connection lost · APIError 1011 This ended the session/s,
  );
  expect(container.querySelector("img, b")).toBeNull();
  expect(text).not.toContain("\u202e");
});

test("the instruction and each call are folded, and open", async () => {
  const { container } = await show();
  const [instruction, tools, call] = folds(container);
  expect([instruction, tools, call].map((fold) => fold!.open)).toEqual([false, false, false]);
  expect(instruction!.textContent).toContain("You are Skyhand.");
  fireEvent.click(call!.querySelector("summary")!);
  expect(call!.open).toBe(true);
  expect(call!.textContent).toMatch(
    /asked forx: 5y: 6You allowed it by voice\.Resultok: trueWhat the model was toldsent: true.*untrusted_title: <img src=x>U\+202E.*picture of the screen \(2 KB\)Steps.*Waiting for your approval4 s.*In total4\.9 s/s,
  );
});

test.each([
  ["Did not run", { result: null, told: null }],
  ["Taken back by the model", { result: null, told: null, withdrawn: true }],
  ["Sent, but nothing changed on screen", { told: { screen_changed: false } }],
  ["You did not allow it", { result: { error: "user did not approve" }, approval: "refused" }],
  ["{\"toString\":null}", { result: { error: { toString: null } } }],
])("a call says: %s", async (outcome, more) => {
  trace = [{ at: 8, kind: "call", data: { ...CALL, ...more } }];
  const { container } = await show([]);
  expect(container.querySelector("summary")!.textContent).toBe(`Click · ${outcome}`);
});

test("a call without an answer says that the model got none", async () => {
  trace = [{ at: 8, kind: "call", data: { name: "strange", result: null, told: null } }];
  await show([]);
  expect(items()[0]).toMatch(/strange · Did not run.*What the model was toldThe model got no answer\.$/);
});

test("a session without a trace says why", async () => {
  trace = [];
  await show();
  expect(screen.getByText(/This session has no trace/)).toBeTruthy();
  expect(screen.queryByRole("listitem")).toBeNull();
});

test("an error is announced and can be tried again", async () => {
  status = 503;
  await show();
  expect(screen.getByText(/Cannot read the history/).closest("[role=status]")).toBeTruthy();
  status = 200;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await act(async () => {});
  expect(items().length).toBeGreaterThan(5);
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Trace of the session" }));
});
