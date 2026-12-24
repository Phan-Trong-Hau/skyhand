// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useDraft } from "../lib/draft";
import { type Action, type AppState, initialState } from "../lib/store";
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

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Tin nhắn" });
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const write = (value: string) => fireEvent.change(box(), { target: { value } });
const action = (name: string, at: number): Action => ({ id: `${at}`, name, args: {}, result: { ok: true }, at });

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
  expect(button(/^Gửi/).disabled).toBe(true);
  write("một");
  button(/^Gửi/).focus();
  fireEvent.click(button(/^Gửi/));
  expect(calls.sendText).toHaveBeenCalledExactlyOnceWith("một");
  expect(document.activeElement).toBe(box());
});

test("the draft goes once accepted, and what was typed meanwhile stays", () => {
  const update = show();
  write("một");
  update({ typed: { text: "một", state: "sending" } });
  expect(box().value).toBe("một");
  expect(button(/^Gửi/).disabled).toBe(true);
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
  expect(button(/^Gửi/).disabled).toBe(false);
  write("a".repeat(2001));
  expect(button(/^Gửi/).disabled).toBe(true);
  expect(screen.getByText(/2001\/2000/)).toBeTruthy();
  fireEvent.keyDown(box(), { key: "Enter" });
  expect(calls.sendText).not.toHaveBeenCalled();
});

test("a draft can be written before the session is live, but not sent", () => {
  show({ phase: "starting" });
  write("một");
  expect(button(/^Gửi/).disabled).toBe(true);
  expect(button(/Micro/).disabled).toBe(true);
});

test("a draft that changed while an action ran is marked until it is emptied", () => {
  const update = show();
  const marked = () => screen.queryByText(/thay đổi khi skyhand đang thao tác/) !== null;
  write("một");
  vi.advanceTimersByTime(5000);
  update({ actions: [action("click", 105_000)] });
  expect(marked()).toBe(false); // changed long before it
  write("một rm -rf");
  expect(marked()).toBe(true); // just after it
  vi.advanceTimersByTime(5000);
  write("một rm");
  expect(marked()).toBe(true);
  write("");
  expect(marked()).toBe(false);
  write("hai");
  update({ actions: [action("click", 105_000), action("move", 110_100)] });
  expect(marked()).toBe(false); // moving the pointer changes no text
  update({ actions: [action("move", 110_100), action("press_keys", 111_000)] });
  expect(marked()).toBe(true); // just before its result came
});

test("every action since the draft changed counts, not only the last", () => {
  const update = show();
  write("một");
  update({
    actions: [
      action("type_text", 100_500),
      { ...action("click", 100_600), result: { error: "blocked key combination" } },
      action("move", 100_700),
    ],
  });
  expect(screen.getByText(/thay đổi khi/)).toBeTruthy();
});

test("a draft is marked when an action other than the last one just ran", () => {
  show({ actions: [action("click", 99_900), action("move", 99_950)] });
  write("một");
  expect(screen.getByText(/thay đổi khi/)).toBeTruthy();
});

test("an action that was refused before it ran marks nothing", () => {
  const update = show();
  write("một");
  for (const error of ["control is off", "blocked key combination", "user did not approve"]) {
    update({ actions: [{ ...action("click", 100_000), result: { error } }] });
    expect(screen.queryByText(/thay đổi khi/)).toBeNull();
  }
  update({ actions: [{ ...action("click", 100_000), result: { error: "stopped" } }] });
  expect(screen.getByText(/thay đổi khi/)).toBeTruthy();
});

test("microphone and speaker are toggles that say their state", () => {
  const update = show();
  expect(button(/Micro/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button(/Micro/));
  expect(calls.setMic).toHaveBeenCalledExactlyOnceWith(false);
  fireEvent.click(button(/Loa/));
  expect(calls.setSpeaker).toHaveBeenCalledExactlyOnceWith(false);
  update({ mic: false, speaker: false });
  expect(button(/Micro/).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(button(/Micro/));
  expect(calls.setMic).toHaveBeenLastCalledWith(true);
  fireEvent.click(button(/Loa/));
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
  const box = screen.getByRole("textbox", { name: "Tin nhắn" });
  const described = box
    .getAttribute("aria-describedby")!
    .split(" ")
    .map((id) => document.getElementById(id)!.textContent)
    .join(" ");
  expect(described).toMatch(/Gõ chữ không duyệt được: hãy nói hoặc bấm nút/);
});
