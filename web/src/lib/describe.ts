/** Words for the model's tools. Arguments are unchecked model output. */

import { text } from "./language";
import type { Text } from "./text/en";

type Args = Record<string, unknown>;

type Label = keyof Text["actions"];

/** The tools that need no more than their name. */
const NAMED: Label[] = ["move", "drag", "type_text", "press_keys", "open_app", "switch_screen"];
/** For one click and for two. */
const CLICKS = new Map<unknown, [Label, Label]>([
  ["right", ["rightClick", "doubleRightClick"]],
  ["middle", ["middleClick", "doubleMiddleClick"]],
]);
const LEFT: [Label, Label] = ["click", "doubleClick"];

export const LIMIT_ERROR = "action limit reached, ask the user";

/** By what the server tells the model, which is English in every language. */
const ERRORS = new Map<string, keyof Text["errors"]>([
  ["control is off", "controlOff"],
  ["user did not approve", "denied"],
  ["stopped", "stopped"],
  ["busy", "busy"],
  ["blocked key combination", "blockedKeys"],
  [
    "not clicked: the screen changed there since you last saw it; look at this picture",
    "changed",
  ],
  ["not clicked: no current picture of the screen, try again", "noFrame"],
  [
    "not opened: no installed application has that name; ask the user which one they mean",
    "noApp",
  ],
  [
    "not opened: several installed applications fit that name; ask the user which one they mean",
    "manyApps",
  ],
  ["not opened: the application could not be started", "notStarted"],
  [
    "nothing was done: another screen is shown now than the one you had seen; look at this picture, and call again if that is still right, or call switch_screen",
    "otherScreen",
  ],
  [
    "nothing was pressed: the pointer could not be kept on the screen that you see. Look at the picture and try once more, then tell the user",
    "offScreen",
  ],
  [
    "nothing was sent: the active window is not on the screen that you see, so keys would go where you cannot see them. Click into a window on this screen, or call switch_screen",
    "windowElsewhere",
  ],
  [LIMIT_ERROR, "limit"],
]);

/**
 * A value from the model or the history file as text. Never String() or join()
 * on one: an object with its own "toString" throws, and takes the page with it.
 */
export function asText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function actionLabel(name: string, args: Args): string {
  const { actions } = text();
  if (name === "click") {
    return actions[(CLICKS.get(args.button) ?? LEFT)[args.count === 2 ? 1 : 0]];
  }
  if (name === "scroll") {
    return Number(asText(args.dy)) < 0 ? actions.scrollUp : actions.scrollDown;
  }
  const label = NAMED.find((known) => known === name);
  return label ? actions[label] : name;
}

/** The points of the screen that a click or drag presses, in the order it does. */
export function targets(name: string, { x, y, x1, y1, x2, y2 }: Args): [number, number][] {
  const points = name === "click" ? [[x, y]] : name === "drag" ? [[x1, y1], [x2, y2]] : [];
  return points.filter((point): point is [number, number] =>
    point.every((value) => typeof value === "number"),
  );
}

export function coordinates({ x, y, x1, y1, x2, y2 }: Args): string | null {
  const numbers = (...values: unknown[]) => values.every((value) => typeof value === "number");
  if (numbers(x, y)) return `${x}, ${y}`;
  if (numbers(x1, y1, x2, y2)) return `${x1}, ${y1} → ${x2}, ${y2}`;
  return null;
}

export function errorText(error: string): string {
  const known = ERRORS.get(error);
  return known ? text().errors[known] : error;
}

/** What turned control on or off, from the history. */
export function controlReason(by: string): string {
  const { controlBy } = text();
  return Object.hasOwn(controlBy, by) ? controlBy[by as keyof typeof controlBy] : controlBy.other;
}

/** What to do about a session error, when we know. */
export function errorHint(detail: string): string | null {
  const { hints } = text();
  if (detail.includes("RESOURCE_EXHAUSTED")) return hints.quota;
  if (/API key|PERMISSION_DENIED|UNAUTHENTICATED/.test(detail)) return hints.key;
  if (detail.includes("NOT_FOUND")) return hints.model;
  return null;
}
