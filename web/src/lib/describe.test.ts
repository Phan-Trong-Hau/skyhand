import { expect, test } from "vitest";
import { actionLabel, coordinates, errorHint, errorText } from "./describe";

test.each([
  ["move", { x: 1, y: 2 }, "Move the mouse"],
  ["click", { x: 1, y: 2 }, "Click"],
  ["click", { x: 1, y: 2, count: 2 }, "Double-click"],
  ["click", { x: 1, y: 2, button: "right" }, "Right-click"],
  ["click", { x: 1, y: 2, button: "middle", count: 2 }, "Double middle-click"],
  ["scroll", { dy: -3 }, "Scroll up"],
  ["scroll", { dy: 3 }, "Scroll down"],
  ["type_text", {}, "Type text"],
  ["press_keys", {}, "Press keys"],
  ["open_app", { name: "Firefox" }, "Open an application"],
  ["switch_screen", { screen: "bottom" }, "Go to another screen"],
  ["constructor", {}, "constructor"],
])("%s %j is %s", (name, args, label) => {
  expect(actionLabel(name, args)).toBe(label);
});

test("coordinates, only when they are numbers", () => {
  expect(coordinates({ x: 5, y: 6 })).toBe("5, 6");
  expect(coordinates({ x1: 1, y1: 2, x2: 3, y2: 4 })).toBe("1, 2 → 3, 4");
  expect(coordinates({ x: "5", y: 6 })).toBeNull();
  expect(coordinates({ text: "a" })).toBeNull();
});

test("a refused key says where to change it, in the app and from source", () => {
  const hint = errorHint("ClientError 1007 API key");
  expect(hint).toContain("Settings");
});

test("known errors are translated and unknown ones kept", () => {
  expect(errorText("control is off")).toBe("Control is off");
  expect(errorText(
    "nothing was pressed: the pointer did not stay on the screen that you see. Try once more, then tell the user",
  )).toMatch(/another screen/);
  expect(errorText("toString")).toBe("toString");
});

test("a click that the second look disagrees with is said so", () => {
  for (const why of ["did not find that target near the point", "found the target only far from the point"]) {
    expect(errorText(`not clicked: a second look ${why}; choose again`)).toBe(
      "Not clicked: unsure of the target",
    );
  }
});
