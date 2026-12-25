// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setLanguage } from "../lib/language";
import { Numbers } from "./Numbers";

const today = new Date();
const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const nothing = { p50: null, p95: null };
const FULL = {
  days: 30,
  sessions: 4,
  connections: { tried: 5, lost: 1, fatal: 0 },
  turns: { count: 40, interrupted: 3, first_ms: { p50: 900, p95: 2100 } },
  calls: [
    { name: "click", count: 1200, errors: 2, unchanged: 1, ms: { p50: 1900, p95: 3000 } },
    { name: "<img src=x>\u202e", count: 1, errors: 1, unchanged: 0, ms: nothing },
  ],
  approvals: { asked: 6, allowed: 5, ms: { p50: 4000, p95: 9000 } },
  tokens: { prompt: 1000, response: 500 },
  cost_usd: 0.42,
  by_day: [{ day, sessions: 2, calls: 12, errors: 1 }],
};
const EMPTY = {
  ...FULL,
  sessions: 0,
  connections: { tried: 0, lost: 0, fatal: 0 },
  turns: { count: 0, interrupted: 0, first_ms: nothing },
  calls: [],
  approvals: { asked: 0, allowed: 0, ms: nothing },
  tokens: null,
  cost_usd: null,
  by_day: [],
};
let status = 200;
let stats: object = FULL;

async function show() {
  const view = render(<Numbers />);
  await act(async () => {});
  return view;
}
const tile = (name: string) => screen.getByText(name, { selector: "dt" }).parentElement!.textContent;

beforeEach(() => {
  [status, stats] = [200, FULL];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(stats), { status })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the tiles say what was measured", async () => {
  await show();
  expect(tile("Sessions")).toContain("440 turns of the model, 3 interrupted");
  expect(tile("Time to first response")).toContain("0.9 smedian; 95% within 2.1 s");
  expect(tile("Lost connections")).toContain("1of 5; 0 ended the session");
  expect(tile("Approvals given")).toContain("5of 6 asked for; median answer after 4 s");
  expect(tile("Tokens")).toContain("1,5001,000 in, 500 out");
  expect(tile("Cost")).toMatch(/0\.42estimate, at paid prices$/);
});

test("what was not measured says so, and is never 0", async () => {
  stats = { ...EMPTY, sessions: 1, by_day: FULL.by_day };
  await show();
  for (const name of ["Tokens", "Cost", "Time to first response"]) {
    expect(tile(name)).toContain("not measured");
    expect(tile(name)).not.toMatch(/\d/);
  }
  expect(screen.getByText("No actions in this time.")).toBeTruthy();
});

test("each tool has a row, its name as plain text", async () => {
  const { container } = await show();
  const [, click, odd] = within(screen.getByRole("table", { name: "By tool" })).getAllByRole("row");
  expect([...click!.children].map((cell) => cell.textContent)).toEqual(["Click", "1,200", "2", "1", "1.9 s", "3 s"]);
  expect(odd!.textContent).toBe("<img src=x>U+202E110not measurednot measured");
  expect(container.querySelector("img")).toBeNull();
});

test("the days are bars without gaps, and a table", async () => {
  const { container } = await show();
  const bars = container.querySelectorAll("[data-day]");
  expect(bars).toHaveLength(30);
  expect(container.querySelectorAll("[data-day] > div")).toHaveLength(1);
  fireEvent.pointerEnter(bars[29]!);
  expect(screen.getByText("12 actions, 1 error, 2 sessions")).toBeTruthy();
  const rows = container.querySelectorAll("details tbody tr");
  expect(rows).toHaveLength(30);
  expect(rows[29]!.textContent).toMatch(/2121$/);
});

test("before the first session there is an explanation and no zeros", async () => {
  stats = EMPTY;
  await show();
  expect(screen.getByText(/There are no numbers yet/)).toBeTruthy();
  expect(screen.queryByText("Cost")).toBeNull();
});

test("an error is announced and can be tried again, with the focus kept", async () => {
  status = 503;
  await show();
  expect(screen.getByText(/Cannot read the history/).closest("[role=status]")).toBeTruthy();
  status = 200;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await act(async () => {});
  expect(screen.getByText("Cost")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Numbers" }));
});

test("it promises no success, and follows the language", async () => {
  const { container } = await show();
  expect(container.textContent).not.toMatch(/success/i);
  act(() => setLanguage("vi"));
  try {
    expect(tile("Chi phí")).toMatch(/0,42.*ước tính, theo giá trả phí/);
    expect(container.textContent).not.toMatch(/thành công/i);
  } finally {
    act(() => setLanguage("en"));
  }
});
