import { expect, test } from "vitest";
import { actionLabel, coordinates, errorHint, errorText } from "./describe";

test.each([
  ["move", { x: 1, y: 2 }, "Di chuột"],
  ["click", { x: 1, y: 2 }, "Bấm chuột"],
  ["click", { x: 1, y: 2, count: 2 }, "Bấm đúp"],
  ["click", { x: 1, y: 2, button: "right" }, "Bấm chuột phải"],
  ["click", { x: 1, y: 2, button: "middle", count: 2 }, "Bấm đúp chuột giữa"],
  ["scroll", { dy: -3 }, "Cuộn lên"],
  ["scroll", { dy: 3 }, "Cuộn xuống"],
  ["type_text", {}, "Gõ chữ"],
  ["press_keys", {}, "Nhấn phím"],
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
  expect(hint).toContain("Đổi khoá API…"); // the item in the tray menu
  expect(hint).toContain("GEMINI_API_KEY");
});

test("known errors are translated and unknown ones kept", () => {
  expect(errorText("control is off")).toBe("Điều khiển đang tắt");
  expect(errorText("toString")).toBe("toString");
});
