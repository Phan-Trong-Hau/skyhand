import { expect, it } from "vitest";
import { follow, type Light } from "../src/glow";

it("follows the pointer from a little behind, then rests exactly there", () => {
  const light: Light = { x: 0, y: 0, glow: 0 };
  const to: Light = { x: 300, y: 40, glow: 1 };
  expect(follow(light, to, 1 / 60)).toBe(false);
  expect(light.x).toBeGreaterThan(0);
  expect(light.x).toBeLessThan(150);
  let frames = 1;
  while (!follow(light, to, 1 / 60)) expect(++frames).toBeLessThan(90);
  expect(light).toEqual(to);
});

it("takes the same time at any frame rate", () => {
  const after = (rate: number) => {
    const light: Light = { x: 0, y: 0, glow: 0 };
    for (let i = 0; i < rate / 10; i++) follow(light, { x: 500, y: 0, glow: 1 }, 1 / rate);
    return light.x;
  };
  expect(after(60)).toBeCloseTo(after(120), 3);
});
