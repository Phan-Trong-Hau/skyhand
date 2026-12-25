// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { domAnimation, LazyMotion } from "motion/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SettingsSheet } from "./SettingsSheet";

const KEY = "AIzaFake-key_for.tests0123456789";
let server: { set: boolean; locked: boolean };
let status: number;
let sent: string[];
const saved = vi.fn();

const field = () => screen.queryByLabelText<HTMLInputElement>(/^Khoá API/);
const type = (value: string) => fireEvent.change(field()!, { target: { value } });
const submit = () => act(async () => fireEvent.submit(document.querySelector("form")!));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  server = { set: false, locked: false };
  status = 200;
  sent = [];
  saved.mockClear();
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (init.method !== "PUT") return { status: 200, json: async () => ({ ...server }) };
    sent.push(init.body as string);
    if (status === 200) server.set = true;
    return { status, json: async () => (status === 200 ? { set: true } : { ok: false }) };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  render(
    <LazyMotion features={domAnimation}>
      <SettingsSheet open="settings" proceed={() => {}} close={() => {}} saved={saved} />
    </LazyMotion>,
  );
  await wait(0);
}

test("saves a key, forgets it, and then only says that there is one", async () => {
  await open();
  expect(screen.getByText("Chưa có khoá.")).toBeTruthy();
  expect(field()!.type).toBe("password");
  type(` ${KEY} `);
  await submit();
  expect(sent).toEqual([JSON.stringify({ key: KEY })]);
  expect(saved).toHaveBeenCalledOnce();
  expect(screen.getByText("Đã có khoá.")).toBeTruthy();
  expect(screen.getByText(/Đã lưu/)).toBeTruthy();
  expect(field()!.value).toBe("");
  expect(document.body.innerHTML).not.toContain(KEY);
});

test("there is no field while the server is locked", async () => {
  server.locked = true;
  await open();
  expect(field()).toBeNull();
  await submit();
  expect(sent).toEqual([]);
});

test("the field goes with what was typed when a session begins elsewhere", async () => {
  await open();
  type(KEY);
  server.locked = true;
  await wait(1000);
  expect(field()).toBeNull();
  server.locked = false;
  await wait(1000);
  expect(field()!.value).toBe("");
});

test.each([
  [400, /không hợp lệ/],
  [409, /đang có phiên/],
  [503, /không ghi được/],
  [401, /không kết nối được/],
])("says why a key was not saved: %i", async (code, words) => {
  await open();
  status = code;
  type(KEY);
  await submit();
  expect(screen.getByRole("alert").textContent).toMatch(words);
  expect(saved).not.toHaveBeenCalled();
  expect(field()!.value).toBe("");
});
