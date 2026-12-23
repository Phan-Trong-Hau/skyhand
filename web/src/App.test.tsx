// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App";
import { type AppState, type Confirm, initialState } from "./lib/store";

const session = vi.hoisted(() => ({
  state: null as unknown as AppState,
  screen: null as MediaStream | null,
  start: vi.fn(async () => {}),
  end: vi.fn(),
  arm: vi.fn(),
  stop: vi.fn(),
  confirm: vi.fn(),
  micLevel: () => 0,
  outLevel: () => 0,
}));
vi.mock("./lib/useSkyhand", () => ({ useSkyhand: () => ({ ...session }) }));

const live: AppState = { ...initialState, phase: "live", status: "connected" };
const request: Confirm = {
  id: "c1",
  name: "type_text",
  args: { text: "rm -rf ~\n\u202egnp.exe", extra: 5 },
  code: "7",
  voice: true,
  decision: "pending",
};
const failed = (id: string, error: string) => ({
  id,
  name: "click",
  args: { x: 1, y: 2 },
  result: { error },
  at: 0,
});
const LIMIT = "action limit reached, ask the user";

let narrow = false;
let resized = () => {};

function show(state: Partial<AppState>) {
  session.state = { ...live, ...state };
  const view = render(<App />);
  return {
    ...view,
    update(next: Partial<AppState>) {
      session.state = { ...live, ...next };
      view.rerender(<App />);
    },
  };
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const sheet = () => screen.getByRole("alertdialog");

beforeEach(() => {
  narrow = false;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") ? !narrow : false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

test("idle shows the three steps and the free-tier data warning", () => {
  show(initialState);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByText("toàn màn hình")).toBeTruthy();
  expect(screen.getByText(/Google có thể dùng/)).toBeTruthy();
  fireEvent.click(button(/^Bắt đầu/));
  expect(session.start).toHaveBeenCalledOnce();
});

test("a live session can be ended, one that is starting cancelled", () => {
  const view = show({});
  fireEvent.click(button(/^Kết thúc/));
  view.update({ ...initialState, phase: "starting" });
  fireEvent.click(button(/^Huỷ/));
  expect(session.end).toHaveBeenCalledTimes(2);
});

test.each<Partial<AppState>>([initialState, {}, { armed: true }, { armed: true, confirm: request }])(
  "STOP and Esc always stop",
  (state) => {
    show(state);
    fireEvent.click(button(/^STOP/));
    expect(session.stop).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(session.stop).toHaveBeenCalledTimes(2);
  },
);

test("the switch arms and stops, and only works in a live session", () => {
  const view = show({});
  const toggle = () => screen.getByRole<HTMLButtonElement>("switch", { name: /Cho phép điều khiển/ });
  fireEvent.click(toggle());
  expect(session.arm).toHaveBeenCalledOnce();
  view.update({ armed: true });
  fireEvent.click(toggle());
  expect(session.stop).toHaveBeenCalledOnce();
  view.update(initialState);
  expect(toggle().disabled).toBe(true);
});

test("armed is said in words, and only while armed", () => {
  const view = show({});
  expect(screen.queryByText("Đang cho phép điều khiển")).toBeNull();
  view.update({ armed: true });
  expect(screen.getByText("Đang cho phép điều khiển")).toBeTruthy();
});

test("an error shows its detail", () => {
  show({ phase: "ended", status: "error", detail: "ClientError 429 RESOURCE_EXHAUSTED" });
  expect(screen.getByText(/ClientError 429 RESOURCE_EXHAUSTED/)).toBeTruthy();
  expect(screen.getByText(/hết hạn mức/)).toBeTruthy();
});

test("a warning is an alert that can be dismissed, and a new one shows again", () => {
  const view = show({ warning: "Không gửi được hình" });
  expect(screen.getByRole("alert").textContent).toContain("Không gửi được hình");
  fireEvent.click(button(/Đóng thông báo/));
  expect(screen.queryByRole("alert")).toBeNull();
  view.update({ warning: null });
  view.update({ warning: "Không gửi được hình" });
  expect(screen.getByRole("alert")).toBeTruthy();
});

test("the transcript renders markup literally", () => {
  const text = "<img src=x onerror=alert(1)>";
  show({ lines: [{ who: "model", text, done: true }] });
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByRole("log").querySelector("img")).toBeNull();
});

test("the transcript follows new lines until the user scrolls up", () => {
  const line = (text: string) => ({ who: "model" as const, text, done: true });
  const view = show({ lines: [line("một")] });
  const log = screen.getByRole("log");
  Object.defineProperties(log, {
    scrollHeight: { value: 1000, configurable: true },
    clientHeight: { value: 200, configurable: true },
  });
  view.update({ lines: [line("một"), line("hai")] });
  expect(log.scrollTop).toBe(1000);
  log.scrollTop = 300;
  fireEvent.scroll(log);
  view.update({ lines: [line("một"), line("hai"), line("ba")] });
  expect(log.scrollTop).toBe(300);
  fireEvent.click(button(/Xuống cuối/));
  expect(log.scrollTop).toBe(1000);
});

test("the transcript stays at its end when its panel shrinks", () => {
  show({ lines: [{ who: "model", text: "một", done: true }] });
  const log = screen.getByRole("log");
  Object.defineProperty(log, "scrollHeight", { value: 700 });
  resized();
  expect(log.scrollTop).toBe(700);
});

test("the feed shows each action with its place and outcome", () => {
  show({
    actions: [
      { id: "1", name: "click", args: { x: 120, y: 80 }, result: { ok: true }, at: 0 },
      failed("2", "control is off"),
    ],
  });
  const [first, second] = within(screen.getByRole("list", { name: "Hoạt động" })).getAllByRole(
    "listitem",
  );
  expect(first!.textContent).toContain("Bấm chuột");
  expect(first!.textContent).toContain("120, 80");
  expect(first!.textContent).toContain("Thành công");
  expect(second!.textContent).toContain("Điều khiển đang tắt");
});

test("the screen preview is collapsed until asked for", () => {
  session.screen = {} as MediaStream;
  const { container } = show({});
  expect(container.querySelector("video")).toBeNull();
  fireEvent.click(button(/Màn hình đang chia sẻ/));
  expect(container.querySelector("video")).toBeTruthy();
  session.screen = null;
});

test("a narrow window shows one panel at a time", () => {
  narrow = true;
  show({ lines: [{ who: "user", text: "xin chào", done: true }] });
  expect(screen.getByText("xin chào")).toBeTruthy();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Hoạt động" }));
  expect(screen.queryByText("xin chào")).toBeNull();
  expect(screen.getByText(/Chưa có thao tác/)).toBeTruthy();
});

test("the action limit asks for speech, says the switch is no use, and offers no button", () => {
  const user = { who: "user" as const, text: "mở tệp", done: true };
  const actions = [failed("1", LIMIT)];
  const view = show({ armed: true, lines: [user], actions });
  const notice = screen.getByText(/hết lượt thao tác/).closest<HTMLElement>("[role=status]")!;
  expect(notice.textContent).toMatch(/nói/i);
  expect(notice.textContent).toMatch(/công tắc.*không/i);
  expect(within(notice).queryByRole("button")).toBeNull();
  // The model talking changes nothing; the user talking does.
  const model = { who: "model" as const, text: "Tôi cần bạn", done: true };
  view.update({ armed: true, lines: [user, model], actions });
  expect(screen.getByText(/hết lượt thao tác/)).toBeTruthy();
  const lines = [user, model, { ...user, text: "tiếp" }];
  view.update({ armed: true, lines, actions });
  expect(screen.queryByText(/hết lượt thao tác/)).toBeNull();
  // Refused again: the speech did not count.
  view.update({ armed: true, lines, actions: [...actions, failed("2", LIMIT)] });
  expect(screen.getByText(/hết lượt thao tác/)).toBeTruthy();
});

test("a request shows the action, every argument and the hidden characters", () => {
  show({ armed: true, confirm: request });
  const text = sheet().textContent;
  expect(text).toContain("Gõ chữ");
  expect(text).toContain("type_text");
  expect(text).toContain("rm -rf ~");
  expect(text).toContain("↵");
  expect(text).toContain("U+202E");
  expect(text).not.toContain("\u202e");
  expect(text).toContain("extra");
  expect(text).toContain("5");
});

test("neither answer has the focus", () => {
  show({ armed: true, confirm: request });
  expect(document.activeElement).toBe(sheet());
});

test("Allow wakes up a second after each new request; Deny at once", () => {
  const view = show({ armed: true, confirm: request });
  const allow = () => within(sheet()).getByRole<HTMLButtonElement>("button", { name: /^Cho phép/ });
  fireEvent.click(allow());
  expect(session.confirm).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(1000));
  expect(allow().disabled).toBe(false);

  view.update({ armed: true, confirm: { ...request, id: "c2" } });
  expect(allow().disabled).toBe(true);
  fireEvent.click(allow());
  expect(session.confirm).not.toHaveBeenCalled();
  fireEvent.click(within(sheet()).getByRole("button", { name: /^Từ chối/ }));
  expect(session.confirm).toHaveBeenLastCalledWith("c2", false);
  act(() => void vi.advanceTimersByTime(1000));
  fireEvent.click(allow());
  expect(session.confirm).toHaveBeenLastCalledWith("c2", true);
});

test("the spoken phrase shows only while voice can approve", () => {
  const view = show({ armed: true, confirm: request });
  expect(sheet().textContent).toContain("cho phép 7");
  view.update({ armed: true, confirm: { ...request, id: "c2", voice: false } });
  expect(sheet().textContent).not.toMatch(/cho phép 7/);
  expect(sheet().textContent).toMatch(/Chỉ nút/);
});

test("after Allow it counts down, points at the target window and can be cancelled", () => {
  show({ armed: true, confirm: { ...request, decision: "countdown" } });
  expect(within(sheet()).queryByRole("button", { name: /^Cho phép/ })).toBeNull();
  expect(sheet().textContent).toContain("Đã cho phép");
  expect(sheet().textContent).toMatch(/Bấm vào cửa sổ/);
  expect(screen.getByRole("timer").textContent).toBe("3");
  act(() => void vi.advanceTimersByTime(1000));
  expect(screen.getByRole("timer").textContent).toBe("2");
  act(() => void vi.advanceTimersByTime(5000));
  expect(screen.getByRole("timer").textContent).toBe("0");
  fireEvent.click(within(sheet()).getByRole("button", { name: /^Huỷ/ }));
  expect(session.confirm).toHaveBeenCalledWith("c1", false);
});
