// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setLanguage } from "../lib/language";
import { HistoryPanel } from "./HistoryPanel";

const at = (day: number) => new Date(2026, 11, day, 9, 30).getTime() / 1000;
const summary = (id: number, day: number, title: string) => ({
  id,
  started_at: at(day),
  ended_at: null,
  title,
  count: 4,
});
const ENTRIES = [
  { at: at(2), kind: "user", data: { text: "<img src=x onerror=alert(1)> gửi đi" } },
  { at: at(2), kind: "confirm", data: { name: "press_keys", args: { keys: ["enter"] }, allowed: true } },
  { at: at(2), kind: "action", data: { name: "type_text", args: { text: "ab\u202ecd" }, result: { error: "stopped" } } },
  { at: at(2), kind: "confirm", data: { name: "press_keys", args: { keys: ["delete"] }, allowed: false } },
  { at: at(2), kind: "model", data: { text: "<b>Đã gửi</b>" } },
];

const TRACE = [{ at: at(2), kind: "note", data: { text: "[skyhand] Control is on." } }];

let sessions = [summary(1, 1, "mở trình duyệt"), summary(2, 2, "")];
let status = 200;
let entriesStatus = 200;
let stored: unknown[] = ENTRIES;
const calls: [method: string, path: string, token: string | null][] = [];
const deletes = () => calls.filter(([method]) => method === "DELETE").map(([, path]) => path);

const reply = (body: unknown, code: number) =>
  new Response(JSON.stringify(code === 200 ? body : { ok: false }), { status: code });

async function server(path: string, init: RequestInit = {}) {
  const method = init.method ?? "GET";
  calls.push([method, path, new Headers(init.headers).get("X-Skyhand-Token")]);
  if (status !== 200) return reply(null, status);
  const id = Number(path.split("/")[3]);
  if (method === "DELETE") {
    sessions = id ? sessions.filter((s) => s.id !== id) : [];
    return reply({ ok: true }, 200);
  }
  if (path === "/api/sessions") return reply({ sessions }, 200);
  if (path.endsWith("/trace")) return reply({ id, trace: TRACE }, 200);
  if (path.startsWith("/api/stats")) return reply({}, 503);
  return reply({ id, entries: stored }, entriesStatus);
}

const close = vi.fn();
const flush = () => act(async () => {});

async function show(props: { wide?: boolean; armed?: boolean; held?: boolean } = {}) {
  const element = (next: typeof props) => (
    <HistoryPanel wide armed={false} held={false} close={close} {...next} />
  );
  const view = render(element(props));
  await flush();
  return { ...view, update: (next: typeof props) => view.rerender(element(next)) };
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const press = async (name: RegExp) => {
  fireEvent.click(button(name));
  await flush();
};
const items = () => within(screen.getByRole("list", { name: /^(Sessions|Các phiên)$/ })).getAllByRole("button");
const open = async (index: number) => {
  fireEvent.click(items()[index]!);
  await flush();
};
const ask = () => screen.getByRole("alertdialog");
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const yes = () => within(ask()).getByRole<HTMLButtonElement>("button", { name: /^Delete/ });
const answer = async (name: RegExp) => {
  wait(1000);
  fireEvent.click(within(ask()).getByRole("button", { name }));
  await flush();
};

beforeEach(() => {
  sessions = [summary(1, 1, "mở trình duyệt"), summary(2, 2, "")];
  status = entriesStatus = 200;
  stored = ENTRIES;
  calls.length = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  sessionStorage.setItem("skyhand-token", "t0k");
  vi.stubGlobal("fetch", vi.fn(server));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

test("lists the sessions newest first, with date and title, using the token", async () => {
  await show();
  expect(calls).toEqual([["GET", "/api/sessions", "t0k"]]);
  const [first, second] = items();
  expect(first!.textContent).toMatch(/Nothing said by you/);
  expect(first!.textContent).toMatch(/2 Dec 2026/);
  expect(second!.textContent).toContain("mở trình duyệt");
  expect(second!.textContent).toMatch(/1 Dec 2026/);
});

test("an opened session shows its lines, actions and answers, all as plain text", async () => {
  const { container } = await show();
  await open(0);
  expect(calls.at(-1)).toEqual(["GET", "/api/sessions/2", "t0k"]);
  const log = screen.getByRole("group", { name: "Content of the session" });
  expect(log.textContent).toMatch(
    /You: <img.*gửi đi.*Allowed.*Type text.*U\+202E.*Stopped.*Not allowed.*Skyhand: <b>Đã gửi<\/b>/s,
  );
  expect(container.querySelector("img, b")).toBeNull();
  expect(log.textContent).toContain("Press keysdelete"); // not as JSON
  expect(log.textContent).not.toContain("\u202e");
  expect(items()[0]!.getAttribute("aria-current")).toBe("true");
});

test("deleting one session asks first", async () => {
  await show();
  await open(0);
  await press(/^Delete this session/);
  expect(deletes()).toEqual([]);
  expect(document.activeElement!.textContent).toBe("Cancel");
  await answer(/^Cancel/);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(button(/^Delete this session/));
  await press(/^Delete this session/);
  await answer(/^Delete/);
  expect(deletes()).toEqual(["/api/sessions/2"]);
  expect(items()).toHaveLength(1);
  expect(screen.queryByRole("group", { name: "Content of the session" })).toBeNull();
});

test("deleting everything asks first", async () => {
  await show();
  await press(/^Delete all/);
  expect(ask().textContent).toMatch(/all saved sessions/);
  expect(deletes()).toEqual([]);
  await answer(/^Delete/);
  expect(deletes()).toEqual(["/api/sessions"]);
  expect(screen.getByText(/No sessions are saved/)).toBeTruthy();
});

test("nothing can be deleted while the model may click", async () => {
  const view = await show();
  await open(0);
  await press(/^Delete all/);
  view.update({ armed: true });
  expect(within(ask()).getByRole<HTMLButtonElement>("button", { name: /^Delete/ }).disabled).toBe(true);
  expect(button(/^Delete this session/).disabled).toBe(true);
  expect(button(/^Delete all/).disabled).toBe(true);
  expect(screen.getByText(/Turn control off to delete/)).toBeTruthy();
});

test("no history yet", async () => {
  sessions = [];
  await show();
  expect(screen.getByText(/No sessions are saved/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Delete all/ })).toBeNull();
});

test.each([
  [503, /Cannot read the history/],
  [401, /access code is missing/],
])("a %i says why and can be tried again", async (code, message) => {
  status = code;
  await show();
  expect(screen.getByText(message).closest("[role=status]")).toBeTruthy();
  status = 200;
  await press(/^Try again/);
  expect(items()).toHaveLength(2);
  expect(document.activeElement).toBe(screen.getByRole("dialog"));
});

test.each([
  ["all", /^Delete all/],
  ["one", /^Delete this session/],
])("a double click cannot delete %s: the answer wakes after a second", async (_, name) => {
  await show();
  await open(0);
  await press(name);
  expect(yes().disabled).toBe(true);
  fireEvent.click(yes());
  wait(999);
  expect(yes().disabled).toBe(true);
  wait(1);
  expect(yes().disabled).toBe(false);
  expect(deletes()).toEqual([]);
});

test("another question has to wake again", async () => {
  await show();
  await open(0);
  await press(/^Delete all/);
  wait(1000);
  await press(/^Delete this session/);
  expect(yes().disabled).toBe(true);
});

test("cancelling a question whose button is now off leaves the focus in the panel", async () => {
  const view = await show();
  await press(/^Delete all/);
  view.update({ armed: true });
  await answer(/^Cancel/);
  expect(document.activeElement).toBe(screen.getByRole("dialog"));
});

test("retrying one session keeps the focus on it", async () => {
  entriesStatus = 503;
  await show();
  await open(0);
  entriesStatus = 200;
  await press(/^Try again/);
  expect(document.activeElement!.tagName).toBe("H3");
});

test("history that cannot be read can still be deleted", async () => {
  status = 503;
  await show();
  await press(/^Delete all/);
  status = 200;
  await answer(/^Delete/);
  expect(deletes()).toEqual(["/api/sessions"]);
  expect(screen.getByText(/No sessions are saved/)).toBeTruthy();
});

test("a delete the server refuses while armed says why", async () => {
  await show();
  status = 409;
  await press(/^Delete all/);
  await answer(/^Delete/);
  expect(screen.getByText(/Not deleted.*Turn control off/)).toBeTruthy();
});

test("turning control on is announced", async () => {
  const view = await show();
  const regions = () => [...view.container.querySelectorAll("[role=status]")];
  const before = regions();
  view.update({ armed: true });
  expect(regions()).toEqual(before);
  expect(screen.getByText(/Turn control off to delete/).closest("[role=status]")).toBeTruthy();
});

test("damaged sessions are left out or made safe", async () => {
  const odd = { toString: null, valueOf: null };
  sessions = [
    { ...summary(1, 1, "lành"), count: odd as unknown as number },
    { ...summary(2, 2, ""), title: odd as unknown as string },
    { ...summary(3, 3, "mất giờ"), started_at: odd as unknown as number },
    { ...summary(4, 4, "mất số"), id: odd as unknown as number },
  ];
  stored = [{ at: odd, kind: "user", data: { text: "vẫn đọc được" } }];
  await show();
  expect(items()).toHaveLength(2);
  expect(items()[0]!.textContent).toContain("Nothing said by you");
  expect(items()[1]!.textContent).toContain("lành");
  await open(1);
  expect(screen.getByRole("group", { name: "Content of the session" }).textContent).toContain("vẫn đọc được");
});

test("damaged entries are left out, and odd arguments are shown, without a crash", async () => {
  const odd = { toString: null, valueOf: null };
  const action = (args: unknown, result: unknown, name = "press_keys") => ({
    at: at(2),
    kind: "action",
    data: { name, args, result },
  });
  stored = [
    action({}, { error: odd }, "move"),
    action({}, { ok: true, error: { message: "x" } }, "drag"),
    action({}, {}, "type_text"),
    action({ keys: [odd] }, { ok: true }),
    action({ dy: odd }, { ok: true }, "scroll"),
    { at: at(2), kind: "confirm", data: { name: "press_keys", args: { keys: [odd] }, allowed: true } },
  ];
  await show();
  await open(0);
  const log = screen.getByRole("group", { name: "Content of the session" });
  expect(log.textContent).not.toMatch(/Move the mouse|Drag|Type text/);
  expect(log.textContent).toMatch(/Press keys.*toString.*Scroll.*Allowed/s);
});

test("an unreachable server says so", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
  await show();
  expect(screen.getByText(/Cannot reach Skyhand/).closest("[role=status]")).toBeTruthy();
});

test("a session that is gone says so", async () => {
  entriesStatus = 404;
  await show();
  await open(0);
  expect(screen.getByText(/no longer exists/)).toBeTruthy();
});

test("a delete that fails says so and keeps the session", async () => {
  await show();
  status = 503;
  await press(/^Delete all/);
  await answer(/^Delete/);
  expect(screen.getByText(/Not deleted/)).toBeTruthy();
  expect(items()).toHaveLength(2);
  expect(document.activeElement).toBe(screen.getByRole("dialog"));
});

test("a narrow window shows the list or one session, with a way back", async () => {
  await show({ wide: false });
  await open(1);
  expect(screen.queryByRole("list", { name: "Sessions" })).toBeNull();
  expect(document.activeElement!.textContent).toMatch(/1 Dec 2026/);
  await press(/^All sessions/);
  expect(document.activeElement).toBe(items()[1]);
});

test("it takes the focus, closes by its button, and is inert under a request", async () => {
  const view = await show();
  const panel = screen.getByRole("dialog", { name: "History" });
  expect(document.activeElement).toBe(panel);
  fireEvent.click(button(/^Close history/));
  expect(close).toHaveBeenCalledOnce();
  view.update({ held: true });
  expect(panel.closest("[inert]")).toBeTruthy();
});

test("what turned control on and off is said, whatever the file holds", async () => {
  stored = [
    { at: at(2), kind: "control", data: { on: true, by: "switch" } },
    { at: at(2), kind: "control", data: { on: false, by: "esc", acting: true } },
    { at: at(2), kind: "control", data: { on: false, by: "<b>" } },
    { at: at(2), kind: "control", data: { on: "no", by: 5 } },
  ];
  await show();
  await open(0);
  const text = screen.getByRole("group", { name: "Content of the session" }).textContent!;
  expect(text).toMatch(/Control on: switch pressed/);
  expect(text).toMatch(/Control off: Esc key.*while Skyhand was working/);
  expect(text.match(/Control o/g)).toHaveLength(3);
});

test("dates and words follow the language", async () => {
  await show();
  act(() => setLanguage("vi"));
  try {
    expect(items()[0]!.textContent).toMatch(/Không có lời của bạn.*2 thg 12, 2026.*4 mục/);
  } finally {
    act(() => setLanguage("en"));
  }
});

const tab = async (name: string) => {
  fireEvent.mouseDown(screen.getByRole("tab", { name }));
  await flush();
};

test("the numbers have a tab of their own, without anything to delete", async () => {
  const view = await show();
  await press(/^Delete all/);
  await tab("Numbers");
  expect(calls.at(-1)).toEqual(["GET", "/api/stats?days=30", "t0k"]);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
  view.update({ armed: true });
  expect(screen.queryByText(/Turn control off to delete/)).toBeNull();
  await tab("Sessions");
  expect(items()).toHaveLength(2);
});

test("an opened session has its trace beside the conversation", async () => {
  await show();
  await open(0);
  expect(calls.map(([, path]) => path)).not.toContain("/api/sessions/2/trace");
  await tab("Trace");
  expect(calls.at(-1)).toEqual(["GET", "/api/sessions/2/trace", "t0k"]);
  expect(screen.getByRole("group", { name: "Trace of the session" }).textContent).toContain("Control is on.");
  await tab("Conversation");
  expect(screen.getByRole("group", { name: "Content of the session" })).toBeTruthy();
});

test("one session in a narrow window hides the tabs above it, the numbers keep them", async () => {
  const view = await show();
  await open(0);
  await tab("Numbers");
  view.update({ wide: false });
  expect(screen.queryByRole("button", { name: /^All sessions/ })).toBeNull();
  await tab("Sessions");
  expect(screen.getByRole("tablist", { name: "History views", hidden: true }).className).toContain("hidden");
});
