// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useDraft } from "../lib/draft";
import { type AppState, initialState } from "../lib/store";
import type { Session } from "../lib/useSkyhand";
import { Composer } from "./Composer";

const live: AppState = { ...initialState, phase: "live", status: "connected" };
const calls = {
  sendText: vi.fn((_text: string) => true),
  setMic: vi.fn(),
  setSpeaker: vi.fn(),
};

function Box({ state }: { state: AppState }) {
  return <Composer session={{ ...calls, state } as unknown as Session} draft={useDraft(state)} />;
}

function show(state: Partial<AppState> = {}) {
  const view = render(<Box state={{ ...live, ...state }} />);
  return (next: Partial<AppState>) => view.rerender(<Box state={{ ...live, ...next }} />);
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const write = (value: string) => fireEvent.change(box(), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ now: 100_000 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

test("Enter sends", () => {
  show();
  write("  mở tệp ");
  const enter = createEvent.keyDown(box(), { key: "Enter" });
  fireEvent(box(), enter);
  expect(enter.defaultPrevented).toBe(true);
  expect(calls.sendText).toHaveBeenCalledExactlyOnceWith("  mở tệp ");
});

test("Shift+Enter breaks the line", () => {
  show();
  write("một");
  const enter = createEvent.keyDown(box(), { key: "Enter", shiftKey: true });
  fireEvent(box(), enter);
  expect(enter.defaultPrevented).toBe(false);
  expect(calls.sendText).not.toHaveBeenCalled();
});

test.each([{ isComposing: true }, { keyCode: 229 }])(
  "Enter that ends an input method's word does not send (%o)",
  (init) => {
    show();
    write("tiếng việt");
    fireEvent.keyDown(box(), { key: "Enter", ...init });
    expect(calls.sendText).not.toHaveBeenCalled();
  },
);

test("holding Enter sends once", () => {
  show();
  write("một");
  fireEvent.keyDown(box(), { key: "Enter" });
  fireEvent.keyDown(box(), { key: "Enter", repeat: true });
  expect(calls.sendText).toHaveBeenCalledOnce();
});

test("the button sends and gives the focus back to the box", () => {
  show();
  expect(button(/^Send/).disabled).toBe(true);
  write("một");
  button(/^Send/).focus();
  fireEvent.click(button(/^Send/));
  expect(calls.sendText).toHaveBeenCalledExactlyOnceWith("một");
  expect(document.activeElement).toBe(box());
});

test("the draft goes once accepted, and what was typed meanwhile stays", () => {
  const update = show();
  write("một");
  update({ typed: { text: "một", state: "sending" } });
  expect(box().value).toBe("một");
  expect(button(/^Send/).disabled).toBe(true);
  update({ typed: { text: "một", state: "accepted" } });
  expect(box().value).toBe("");
  write("hai");
  update({ typed: { text: "hai", state: "sending" } });
  write("hai ba");
  update({ typed: { text: "hai", state: "accepted" } });
  expect(box().value).toBe("ba");
});

test("a refused draft stays and is never sent again by itself", () => {
  const update = show();
  write("một");
  update({ typed: { text: "một", state: "sending" } });
  update({ typed: { text: "một", state: "refused" } });
  fireEvent.blur(box());
  update({ status: "reconnecting" });
  update({ status: "connected" });
  vi.advanceTimersByTime(60_000);
  expect(box().value).toBe("một");
  expect(calls.sendText).not.toHaveBeenCalled();
});

test("a message over 2000 characters cannot be sent, and says why", () => {
  show();
  write("😀".repeat(2000));
  expect(button(/^Send/).disabled).toBe(false);
  write("a".repeat(2001));
  expect(button(/^Send/).disabled).toBe(true);
  expect(screen.getByText(/2,001\/2,000/)).toBeTruthy();
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(calls.sendText).not.toHaveBeenCalled();
});

test("a draft can be written before the session is live, but not sent", () => {
  show({ phase: "starting" });
  write("một");
  expect(button(/^Send/).disabled).toBe(true);
  expect(button(/Microphone/).disabled).toBe(true);
});

const locked = () => box().readOnly && screen.queryByText(/box is locked/) !== null;

test("the box is read-only while the model acts, and for as long as the server takes nothing", () => {
  const update = show();
  write("một");
  vi.advanceTimersByTime(1000);
  update({ acting: true });
  expect(locked()).toBe(true);
  write("một rm -rf");
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(button(/^Send/).disabled).toBe(true);
  update({ acting: false });
  act(() => vi.advanceTimersByTime(1900));
  write("một rm -rf");
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(locked()).toBe(true);
  act(() => vi.advanceTimersByTime(200));
  expect(locked()).toBe(false);
  expect(box().value).toBe("một");
  expect(calls.sendText).not.toHaveBeenCalled();
  write("một hai");
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(calls.sendText).toHaveBeenCalledExactlyOnceWith("một hai");
});

test("actions in a row do not open the box between them", () => {
  const update = show({ acting: true });
  update({ acting: false });
  act(() => vi.advanceTimersByTime(1500));
  update({ acting: true });
  update({ acting: false });
  act(() => vi.advanceTimersByTime(1500));
  expect(locked()).toBe(true);
  act(() => vi.advanceTimersByTime(600));
  expect(locked()).toBe(false);
});

test("text that overtook the news of the action is undone", () => {
  const update = show();
  write("một");
  vi.advanceTimersByTime(1000);
  write("một f");
  vi.advanceTimersByTime(20);
  write("một fb.com");
  vi.advanceTimersByTime(20);
  update({ acting: true });
  expect(box().value).toBe("một");
});

test("a message accepted as an action begins still leaves the box", () => {
  const update = show();
  write("một");
  vi.advanceTimersByTime(1000);
  update({ typed: { text: "một", state: "sending" } });
  update({ typed: { text: "một", state: "accepted" }, acting: true });
  expect(box().value).toBe("");
});

test("microphone and speaker are toggles that say their state", () => {
  const update = show();
  expect(button(/Microphone/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button(/Microphone/));
  expect(calls.setMic).toHaveBeenCalledExactlyOnceWith(false);
  fireEvent.click(button(/Speaker/));
  expect(calls.setSpeaker).toHaveBeenCalledExactlyOnceWith(false);
  update({ mic: false, speaker: false });
  expect(button(/Microphone/).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(button(/Microphone/));
  expect(calls.setMic).toHaveBeenLastCalledWith(true);
  fireEvent.click(button(/Speaker/));
  expect(calls.setSpeaker).toHaveBeenLastCalledWith(true);
});

test("the box takes the focus when a session without a microphone goes live", () => {
  const update = show({ phase: "starting", mic: false });
  expect(document.activeElement).not.toBe(box());
  update({ mic: false });
  expect(document.activeElement).toBe(box());
});

test("it does not take the focus from a session with one", () => {
  const update = show({ phase: "starting" });
  update({});
  update({ mic: false });
  expect(document.activeElement).not.toBe(box());
});

test("says by the box that typing never approves an action", () => {
  show();
  const box = screen.getByRole("textbox", { name: "Message" });
  const described = box
    .getAttribute("aria-describedby")!
    .split(" ")
    .map((id) => document.getElementById(id)!.textContent)
    .join(" ");
  expect(described).toMatch(/Typing cannot approve: speak or press the button/);
});
