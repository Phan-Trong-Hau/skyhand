import { describe, expect, it } from "vitest";
import { checkSurface, frameSize } from "./capture";

describe("checkSurface", () => {
  it.each([
    ["monitor", "ok"],
    ["window", "rejected"],
    ["browser", "rejected"],
    [undefined, "unknown"],
  ] as const)("%s is %s", (displaySurface, verdict) => {
    expect(checkSurface({ displaySurface })).toBe(verdict);
  });
});

describe("frameSize", () => {
  it("shrinks the long side", () => {
    expect(frameSize(3840, 2160)).toEqual([1536, 864]);
    expect(frameSize(2160, 3840)).toEqual([864, 1536]);
    expect(frameSize(800, 600)).toEqual([800, 600]);
    expect(frameSize(10000, 1)).toEqual([1536, 1]);
  });
});
