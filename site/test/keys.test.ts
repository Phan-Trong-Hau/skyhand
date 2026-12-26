import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { edit, held, KEYS, laid, meant, MIDDLE, type Spring, spring } from "../src/keys";

const cap = (id: string) => KEYS.findIndex((key) => key.id === id);
/** An element, as far as closest() goes: inside those that `is` names. */
const inside = (is: string) => ({ closest: (selector: string) => (selector.split(/[ ,]+/).includes(is) ? {} : null) });
const press = (key: string, more: object = {}) =>
  meant({ key, code: "", ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: inside("body"), ...more });

describe("a real key", () => {
  it("moves its cap, whatever its case or accent", () => {
    expect(press("h")).toEqual({ typed: "h", cap: cap("h") });
    expect(press("H")).toEqual({ typed: "H", cap: cap("h") });
    expect(press("ế")).toEqual({ typed: "ế", cap: cap("e") });
    expect(press("đ")).toEqual({ typed: "đ", cap: cap("d") });
    expect(press("Backspace")).toEqual({ typed: "back", cap: cap("back") });
    expect(press("Escape")).toEqual({ typed: "esc", cap: cap("esc") });
  });

  it("is known by its place when an input method hides its letter", () => {
    expect(press("Process", { code: "KeyA" })).toEqual({ typed: "a", cap: cap("a") });
  });

  it("is typed even without a cap, unless it writes nothing", () => {
    expect(press("7")).toEqual({ typed: "7", cap: -1 });
    for (const key of ["Shift", "Tab", "ArrowDown", "F5", "Enter"]) expect(press(key), key).toBeNull();
  });

  it("is left alone in shortcuts, in fields and where someone else used it", () => {
    for (const held of ["ctrlKey", "metaKey", "altKey", "defaultPrevented"]) expect(press("c", { [held]: true }), held).toBeNull();
    for (const field of ["textarea", "select"]) expect(press("c", { target: inside(field) }), field).toBeNull();
  });

  it("does not type a space where that presses a button", () => {
    expect(press(" ", { target: inside("button") })).toBeNull();
    expect(press("a", { target: inside("button") })).not.toBeNull();
    expect(press(" ")).toEqual({ typed: " ", cap: cap(" ") });
  });
});

it("writes, takes back, clears, and keeps no more than it shows", () => {
  expect(["h", "i", "back", "e", " "].reduce(edit, "")).toBe("he ");
  expect(edit("xin chào", "esc")).toBe("");
  expect(edit("", "back")).toBe("");
  expect([..."a".repeat(200)].reduce(edit, "").length).toBeLessThan(30);
});

it("goes a little past its end, then rests there", () => {
  const state: Spring = { at: 0, speed: 0 };
  let most = 0;
  for (let i = 0; i < 60; i++) {
    spring(state, 1, 1 / 60);
    most = Math.max(most, state.at);
  }
  expect(most).toBeGreaterThan(1.05);
  expect(most).toBeLessThan(1.4);
  expect(state.at).toBeCloseTo(1, 2);
});

it("has a place for each key, in the order of its number, without overlaps", () => {
  expect(new Set(KEYS.map(({ id }) => id)).size).toBe(31);
  KEYS.slice(1).forEach((key, i) => {
    const before = KEYS[i]!;
    if (key.row === before.row) expect(key.x - key.half).toBeCloseTo(before.x + before.half);
    else expect(key.row).toBe(before.row + 1);
  });
});

it("lays the buttons where the camera sees the board", () => {
  const m = /\((.*)\)/.exec(laid([0, 0, 0], 360, 330))![1]!.split(",").map(Number);
  const at = (x: number, y: number) => [0, 1].map((i) => (m[i]! * x + m[4 + i]! * y + m[12 + i]!) / (m[3]! * x + m[7]! * y + m[15]!));
  const [x, y] = at(200, 88); // the middle of the box
  expect(x).toBeCloseTo(180 + MIDDLE[0] * 112, -1);
  expect(y).toBeCloseTo(165 - MIDDLE[1] * 112, -1);
  const turned = /\((.*)\)/.exec(laid(held(1, 1, -1), 360, 330))![1]!.split(",").map(Number);
  expect(turned.every(Number.isFinite)).toBe(true);
});

it("never stops a key of the keyboard, and sends nothing", () => {
  const code = readFileSync(join(import.meta.dirname, "../src/keys.ts"), "utf8");
  expect(code.match(/.*preventDefault\(.*/g)).toEqual([expect.stringContaining('"mousedown"')]);
  expect(code).not.toMatch(/fetch|sendBeacon|XMLHttp|WebSocket|localStorage|sessionStorage|cookie|\.focus\(/);
});
