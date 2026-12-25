import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { changeLanguage, language, loadLanguage, setLanguage, text } from "./language";

let reply: () => Promise<Response>;
const calls = vi.fn((_url: string, _init: RequestInit) => reply());
const answer = (status: number, body: unknown) => async () => Response.json(body, { status });

beforeEach(() => {
  setLanguage("en");
  calls.mockClear();
  vi.stubGlobal("location", { hash: "", pathname: "/", search: "" });
  vi.stubGlobal("sessionStorage", { getItem: () => "tok" });
  vi.stubGlobal("fetch", calls);
});
afterEach(() => vi.unstubAllGlobals());

test("follows the server", async () => {
  reply = answer(200, { language: "vi" });
  await loadLanguage();
  expect(language()).toBe("vi");
  expect(text().start).toBe("Bắt đầu");
  const [url, init] = calls.mock.lastCall!;
  expect([url, init.method]).toEqual(["/api/language", "GET"]);
  expect(new Headers(init.headers).get("X-Skyhand-Token")).toBe("tok");
});

test.each([
  ["no endpoint", async () => new Response("Not Found", { status: 404 })],
  ["an unknown language", answer(200, { language: "toString" })],
  ["no language", answer(200, null)],
  ["no JSON", async () => new Response("<html>")],
  ["no answer", () => Promise.reject(new TypeError())],
])("stays in English with %s", async (_case, given) => {
  reply = given;
  await loadLanguage();
  expect(language()).toBe("en");
});

test("goes back to English if the endpoint is gone, but not for want of an answer", async () => {
  setLanguage("vi");
  reply = () => Promise.reject(new TypeError());
  await loadLanguage();
  expect(language()).toBe("vi");
  reply = async () => new Response("Not Found", { status: 404 });
  await loadLanguage();
  expect(language()).toBe("en");
});

test("tells the server of a change", async () => {
  reply = answer(200, { language: "vi" });
  expect(await changeLanguage("vi")).toBeNull();
  expect(language()).toBe("vi");
  const [url, init] = calls.mock.lastCall!;
  expect([url, init.method, init.body]).toEqual(["/api/language", "POST", '{"language":"vi"}']);
  expect(new Headers(init.headers).get("X-Skyhand-Token")).toBe("tok");
});

test.each([
  ["a session runs", answer(409, { ok: false }), /there is a session/],
  ["it is refused", answer(401, { ok: false }), /cannot reach/],
  ["nothing answers", () => Promise.reject(new TypeError()), /cannot reach/],
])("changes nothing when %s", async (_case, given, problem) => {
  reply = given;
  expect(await changeLanguage("vi")).toMatch(problem);
  expect(language()).toBe("en");
});
