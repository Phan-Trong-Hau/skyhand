import { afterEach, expect, test, vi } from "vitest";
import type { Entry } from "./history";
import { fillDays, readStats, readTrace, timeline, type TraceRecord } from "./trace";

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal("location", { hash: "", pathname: "/", search: "" }) &&
  vi.stubGlobal("sessionStorage", { getItem: () => "t0k", setItem() {} }) &&
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => void vi.unstubAllGlobals());

const nothing = { p50: null, p95: null };
const STATS = {
  days: 30,
  sessions: 0,
  connections: { tried: 0, lost: 0, fatal: 0 },
  turns: { count: 0, interrupted: 0, first_ms: nothing },
  calls: [],
  approvals: { asked: 0, allowed: 0, ms: nothing },
  tokens: null,
  cost_usd: null,
  by_day: [],
};
const call = (at: number, more: object = {}) => ({
  at,
  kind: "call",
  data: { id: "a", turn: 1, name: "click", args: { x: 1 }, total_ms: 2000, result: { ok: true }, told: null, ...more },
});

test("statistics are asked for by days, with the token", async () => {
  answer(STATS);
  const stats = await readStats(30);
  expect(fetch).toHaveBeenCalledWith("/api/stats?days=30", expect.objectContaining({ headers: { "X-Skyhand-Token": "t0k" } }));
  expect(stats).toMatchObject({ sessions: 0, tokens: null, cost: null, days: 30 });
  expect(stats.firstMs).toEqual(nothing);
});

test("what was not measured stays null, and is never 0", async () => {
  answer({ ...STATS, turns: { count: 2, interrupted: 0 }, tokens: { prompt: 5 }, cost_usd: "1" });
  expect(await readStats(30)).toMatchObject({ firstMs: nothing, tokens: null, cost: null });
});

test.each([
  ["a count is missing", { ...STATS, connections: { tried: 1 } }, 200],
  ["the answer is not an object", [], 200],
  ["the server has no such endpoint", {}, 404],
])("statistics cannot be read if %s", async (_, body, status) => {
  answer(body, status);
  await expect(readStats(30)).rejects.toThrow("Cannot read the history");
});

test("damaged tools and days are left out", async () => {
  answer({
    ...STATS,
    calls: [{ name: "click", count: 2, errors: 1, unchanged: 0, ms: nothing }, { name: 5 }, null],
    by_day: [{ day: "2026-12-25", sessions: 1, calls: 2, errors: 1 }, { day: "soon", sessions: 1, calls: 1, errors: 0 }],
  });
  const { calls, byDay } = await readStats(30);
  expect(calls.map(({ name }) => name)).toEqual(["click"]);
  expect(byDay.map(({ day }) => day)).toEqual(["2026-12-25"]);
});

test("days without anything are filled in, up to today", () => {
  const some = [
    { day: "2026-12-01", sessions: 1, calls: 3, errors: 0 },
    { day: "2026-12-03", sessions: 2, calls: 5, errors: 1 },
  ];
  const days = fillDays(some, 7, new Date(2026, 11, 5, 23, 30));
  expect(days.map(({ day }) => day)).toEqual([
    "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
  ]);
  expect(days.map(({ calls }) => calls)).toEqual([0, 0, 3, 0, 5, 0, 0]);
});

test("the part of a day at the far end of the period is kept, but nothing older", () => {
  const today = new Date(2026, 11, 5);
  const on = (day: string) => [{ day, sessions: 1, calls: 1, errors: 0 }];
  expect(fillDays(on("2026-11-28"), 7, today)).toHaveLength(8);
  expect(fillDays(on("1970-01-01"), 7, today)).toHaveLength(7);
});

test("records that are damaged or of an unknown kind are left out", async () => {
  answer({ id: 1, trace: [
    call(5), { at: 1, kind: "weather", data: {} }, { at: "x", kind: "note", data: { text: "a" } },
    { at: 1, kind: "note", data: { text: 5 } }, { at: 1, kind: "call", data: { name: 5 } }, null,
    { at: 6, kind: "lost", data: { detail: "APIError 1011", fatal: true } },
  ] });
  const found = await readTrace(1);
  expect(found.map(({ kind }) => kind)).toEqual(["call", "lost"]);
  expect(found[0]).toMatchObject({ at: 5000, ms: { total: 2000, wait: null }, told: null, approval: null });
});

test("a trace that is not a list cannot be read, and a session may be gone", async () => {
  answer({ id: 1 });
  await expect(readTrace(1)).rejects.toThrow("Cannot read the history");
  answer({}, 404);
  await expect(readTrace(1)).rejects.toThrow("no longer exists");
});

test("entries and records are merged by time, and a call is shown once", async () => {
  answer({ id: 1, trace: [call(10)] });
  const trace: TraceRecord[] = await readTrace(1);
  const args = { x: 1 };
  const entries: Entry[] = [
    { at: 7000, kind: "user", text: "go" },
    { at: 8500, kind: "confirm", name: "click", args, allowed: true },
    { at: 9500, kind: "action", name: "click", args, result: { ok: true } },
    { at: 9600, kind: "action", name: "drag", args, result: { ok: true } }, // in no record
    { at: 60_000, kind: "action", name: "click", args, result: { ok: true } }, // after tracing ended
    { at: 61_000, kind: "model", text: "done" },
  ];
  expect(timeline(entries, trace).map(({ at, kind }) => [at, kind])).toEqual([
    [7000, "user"], [9600, "action"], [10_000, "call"], [60_000, "action"], [61_000, "model"],
  ]);
});
