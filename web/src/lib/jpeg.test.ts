import { expect, test } from "vitest";
import { greys, OVERVIEW } from "./jpeg";

test("greys has one byte a pixel, by brightness", () => {
  const rgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  const [black, white, green, blue] = greys(rgba);
  expect([black, white]).toEqual([0, 255]);
  expect(green).toBeGreaterThan(blue!);
});

test("the size is the one src/skyhand/frames.py expects", () => {
  expect(OVERVIEW).toEqual([384, 216]);
});
