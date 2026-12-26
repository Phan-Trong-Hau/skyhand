// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { domAnimation, LazyMotion } from "motion/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { language, setLanguage } from "../lib/language";
import { SettingsSheet } from "./SettingsSheet";

const KEY = "AIzaFake-key_for.tests0123456789";
let server: { set: boolean; locked: boolean };
let status: number;
let sent: string[];
let languageStatus: number;
let idle: { minutes?: number; status: number };
let hearing: { hearing?: string; status: number };
const saved = vi.fn();

const field = () => screen.queryByLabelText<HTMLInputElement>(/API key$/);
const type = (value: string) => fireEvent.change(field()!, { target: { value } });
const submit = () => act(async () => fireEvent.submit(document.querySelector("form")!));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  server = { set: false, locked: false };
  status = 200;
  sent = [];
  saved.mockClear();
  setLanguage("en");
  languageStatus = 200;
  idle = { minutes: 5, status: 200 };
  hearing = { hearing: "any", status: 200 };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/language") {
      sent.push(`${init.method} ${init.body as string}`);
      return { status: languageStatus, json: async () => JSON.parse(init.body as string) };
    }
    if (url === "/api/hearing") {
      if (init.method === "PUT") sent.push(`hearing ${init.body as string}`);
      if (init.method === "PUT" && hearing.status === 200) hearing.hearing = JSON.parse(init.body as string).hearing;
      const body = init.method === "PUT" && hearing.status !== 200 ? { ok: false } : { hearing: hearing.hearing };
      return { status: hearing.status, json: async () => body };
    }
    if (url === "/api/idle") {
      if (init.method === "PUT") sent.push(`idle ${init.body as string}`);
      if (init.method === "PUT" && idle.status === 200) idle.minutes = JSON.parse(init.body as string).minutes;
      const body = init.method === "PUT" && idle.status !== 200 ? { ok: false } : { minutes: idle.minutes };
      return { status: idle.status, json: async () => body };
    }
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
  expect(screen.getByText("There is no key yet.")).toBeTruthy();
  expect(field()!.type).toBe("password");
  type(` ${KEY} `);
  await submit();
  expect(sent).toEqual([JSON.stringify({ key: KEY })]);
  expect(saved).toHaveBeenCalledOnce();
  expect(screen.getByText("There is a key.")).toBeTruthy();
  expect(screen.getByText(/Saved/)).toBeTruthy();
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
  [400, /not valid/],
  [409, /there is a session/],
  [503, /cannot write/],
  [401, /cannot reach/],
])("says why a key was not saved: %i", async (code, words) => {
  await open();
  status = code;
  type(KEY);
  await submit();
  expect(screen.getByRole("alert").textContent).toMatch(words);
  expect(saved).not.toHaveBeenCalled();
  expect(field()!.value).toBe("");
});

const choice = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });

test("the language is chosen here, and holds at once", async () => {
  await open();
  expect(screen.getByRole("radiogroup", { name: "Language" })).toBeTruthy();
  expect(choice("English").checked).toBe(true);
  await act(async () => fireEvent.click(choice("Tiếng Việt")));
  expect(sent).toEqual(['POST {"language":"vi"}']);
  expect(choice("Tiếng Việt").checked).toBe(true);
  expect(screen.getByRole("radiogroup", { name: "Ngôn ngữ" })).toBeTruthy();
  expect(screen.getByText("Chưa có khoá.")).toBeTruthy();
  await act(async () => fireEvent.click(choice("English")));
  expect(screen.getByText("There is no key yet.")).toBeTruthy();
});

test("the language is fixed during a session", async () => {
  server.locked = true;
  await open();
  expect(choice("English").disabled).toBe(true);
  expect(choice("Tiếng Việt").disabled).toBe(true);
  expect(screen.getByText(/language cannot be changed during a session/)).toBeTruthy();
});

test.each([
  [409, /there is a session/],
  [404, /cannot reach/],
])("the old language stays when the server answers %i", async (code, words) => {
  await open();
  languageStatus = code;
  await act(async () => fireEvent.click(choice("Tiếng Việt")));
  expect(language()).toBe("en");
  expect(choice("English").checked).toBe(true);
  expect(screen.getByText(words).closest("[role=status]")).toBeTruthy();
});

const idleTime = () => screen.queryByLabelText<HTMLSelectElement>("End a forgotten session");
const chooseIdle = (value: string) => act(async () => fireEvent.change(idleTime()!, { target: { value } }));

test("the idle time is chosen here, and can be turned off", async () => {
  await open();
  expect(idleTime()!.value).toBe("5");
  await chooseIdle("0");
  expect(sent).toEqual(['idle {"minutes":0}']);
  expect(idleTime()!.selectedOptions[0]!.textContent).toBe("Never");
});

test("the idle time is fixed during a session", async () => {
  server.locked = true;
  await open();
  expect(idleTime()!.disabled).toBe(true);
  expect(screen.getByText(/This cannot be changed during a session/)).toBeTruthy();
});

test.each([
  [409, /there is a session/],
  [503, /could not save/],
])("the old idle time stays when the server answers %i", async (code, words) => {
  await open();
  idle.status = code;
  await chooseIdle("0");
  expect(idleTime()!.value).toBe("5");
  expect(screen.getByText(words)).toBeTruthy();
});

test("without an answer there is no idle time to choose", async () => {
  idle.minutes = undefined;
  await open();
  expect(idleTime()).toBeNull();
});

const spoken = () => screen.queryByLabelText<HTMLSelectElement>("I speak");
const chooseSpoken = (value: string) => act(async () => fireEvent.change(spoken()!, { target: { value } }));

test("the language spoken is chosen here", async () => {
  await open();
  expect(spoken()!.value).toBe("any");
  await chooseSpoken("vi");
  expect(sent).toEqual(['hearing {"hearing":"vi"}']);
  expect(spoken()!.selectedOptions[0]!.textContent).toBe("Tiếng Việt");
});

test("the old language spoken stays when the server refuses", async () => {
  await open();
  hearing.status = 409;
  await chooseSpoken("vi");
  expect(spoken()!.value).toBe("any");
  expect(screen.getByText("Not changed: there is a session. End it and try again.")).toBeTruthy();
});
