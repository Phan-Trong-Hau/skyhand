// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useSkyhand } from "./useSkyhand";

test.each(["skyhand:end", "skyhand:unshare"])(
  "takes %s from the desktop app, which else closes the page",
  (name) => {
    const taken = () => !dispatchEvent(new Event(name, { cancelable: true }));
    const { unmount } = renderHook(useSkyhand);
    expect(taken()).toBe(true);
    unmount();
    expect(taken()).toBe(false);
  },
);
