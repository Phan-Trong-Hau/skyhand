/** The wire protocol shared with src/skyhand/protocol.py and server.py. */

import { isLevel, type Level } from "./level";

export type Who = "user" | "model";
export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "error";
/** "window", for open_app: "active", "open" but not active, or "not seen". */
export type ToolResult = { ok: true; window?: string } | { error: string };

export type ServerEvent =
  /** "typed": an accepted typed message, as a whole line; absent for speech. */
  | { type: "transcript"; who: Who; text: string; typed?: boolean }
  | { type: "turn_complete" }
  | { type: "interrupted" }
  | { type: "action"; id: string; name: string; args: Record<string, unknown>; result: ToolResult }
  /** Before any input of the model's, and after it: what is typed in between may be its. */
  | { type: "acting"; value: boolean }
  | { type: "status"; state: ConnectionStatus; detail: string }
  /** "by" is for the history. */
  | { type: "armed"; value: boolean; by?: string }
  /** By itself: nobody was there for so many minutes, or the computer has been asleep. */
  | { type: "session_ended"; reason: "idle" | "suspend" | "lock"; minutes: number }
  | {
      type: "confirm_request";
      id: string;
      name: string;
      args: Record<string, unknown>;
      code: string;
      /** False once only the button can approve. */
      voice: boolean;
      /** What the model has typed since its last Enter; absent if nothing. */
      typed?: string[];
      /** The end of what it typed before that, which may still wait in another window. */
      typed_before?: string[];
      /** Whether it pressed keys that may have changed either, or put other text there. */
      typed_edited?: boolean;
      /** Which of the frames sent on this connection shows the target, from 1; for a click or drag. */
      frame?: number;
      /** That picture itself, in base64, when the server captures the screen. */
      jpeg?: string;
    }
  /** "off": only the button can approve now; "repeat": the phrase was ignored, as the model was audible. */
  | { type: "confirm_voice"; id: string; state: "off" | "repeat" }
  | { type: "confirm_closed"; id: string; allowed: boolean }
  /** The wait after Allow is over; the sheet may cover the target, so it has to go. */
  | { type: "confirm_done"; id: string }
  /** "busy": the model is or was just acting, or is not connected; "echo": it repeats what the model typed. */
  | { type: "text_refused"; reason: "busy" | "echo" }
  /** The reply to "mic"; refused when the model may have pressed the switch. */
  | { type: "mic_answer"; on: boolean; allowed: boolean }
  | { type: "speaker_answer"; on: boolean; allowed: boolean }
  /** The permission level that now holds. */
  | { type: "level"; level: Level }
  /** Whether the server gets pictures of the screen; many: there are several that it cannot tell apart, so no control. */
  | { type: "screen"; watching: boolean; many: boolean }
  /** Whether the STOP button on the screen, outside this page, could be shown. */
  | { type: "stop_button"; shown: boolean }
  /** "history": this session is no longer being saved; "monitors": one has come or gone, so control is off. */
  | { type: "warning"; code: "history" | "windows" | "lock" | "monitors" };

export type StopBy = "button" | "switch" | "esc" | "monitor";

export type ClientMessage =
  | { type: "arm" }
  /** By itself, as a session begins; refused if STOP has come since `stops` was read. */
  | { type: "arm"; stops: number }
  /** "by" is for the history. */
  | { type: "stop"; by?: StopBy }
  /** Off while the user chooses a level; "resume" does nothing if anything else has stopped it. */
  | { type: "pause" }
  | { type: "resume" }
  | { type: "confirm"; id: string; allow: boolean }
  /** Asks to turn the microphone on or off. */
  | { type: "mic"; on: boolean }
  | { type: "speaker"; on: boolean }
  /** Made by `messageText`; the server ignores anything else without a word. */
  | { type: "text"; text: string };

export const AUDIO_TAG = 1;
export const FRAME_TAG = 2;
/** The small copy of the frame that follows at once. */
export const OVERVIEW_TAG = 3;
/** Alone: asks the server for a picture, where it captures the screen. */
export const LOOK_TAG = 4;

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";

const CHECKS: Record<ServerEvent["type"], (e: Fields) => boolean> = {
  transcript: (e) =>
    (e.who === "user" || e.who === "model") &&
    isString(e.text) &&
    (e.typed === undefined || typeof e.typed === "boolean"),
  turn_complete: () => true,
  interrupted: () => true,
  action: (e) =>
    isString(e.id) &&
    isString(e.name) &&
    isObject(e.args) &&
    isObject(e.result) &&
    ("error" in e.result
      ? isString(e.result.error)
      : e.result.ok === true && (e.result.window === undefined || isString(e.result.window))),
  status: (e) =>
    ["connecting", "connected", "reconnecting", "error"].includes(e.state as string) &&
    isString(e.detail),
  acting: (e) => typeof e.value === "boolean",
  armed: (e) => typeof e.value === "boolean",
  session_ended: (e) =>
    ["idle", "suspend", "lock"].includes(e.reason as string) && typeof e.minutes === "number",
  confirm_request: (e) =>
    isString(e.id) &&
    isString(e.name) &&
    isObject(e.args) &&
    isString(e.code) &&
    typeof e.voice === "boolean" &&
    [e.typed, e.typed_before].every(
      (pieces) => pieces === undefined || (Array.isArray(pieces) && pieces.every(isString)),
    ) &&
    (e.typed_edited === undefined || typeof e.typed_edited === "boolean") &&
    (e.frame === undefined || typeof e.frame === "number") &&
    (e.jpeg === undefined || isString(e.jpeg)),
  confirm_voice: (e) => isString(e.id) && (e.state === "off" || e.state === "repeat"),
  confirm_done: (e) => isString(e.id),
  confirm_closed: (e) => isString(e.id) && typeof e.allowed === "boolean",
  text_refused: (e) => e.reason === "busy" || e.reason === "echo",
  mic_answer: (e) => typeof e.on === "boolean" && typeof e.allowed === "boolean",
  speaker_answer: (e) => typeof e.on === "boolean" && typeof e.allowed === "boolean",
  screen: (e) => typeof e.watching === "boolean" && typeof e.many === "boolean",
  stop_button: (e) => typeof e.shown === "boolean",
  level: (e) => isLevel(e.level),
  warning: (e) => ["history", "windows", "lock", "monitors"].includes(e.code as string),
};

/** A server event, or null for anything malformed or unknown. */
export function parseEvent(data: string): ServerEvent | null {
  let event: unknown;
  try {
    event = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(event) || !isString(event.type) || !Object.hasOwn(CHECKS, event.type)) return null;
  return CHECKS[event.type as ServerEvent["type"]](event) ? (event as ServerEvent) : null;
}

export const MAX_TEXT = 2000; // code points

export const textLength = (text: string): number => [...text].length;

/** What to send for a draft, or null if the server would not take it. */
export function messageText(draft: string): string | null {
  const text = draft.trim();
  const visible = /[\p{L}\p{N}\p{P}\p{S}]/u.test(text);
  return visible && text.isWellFormed() && textLength(text) <= MAX_TEXT ? text : null;
}

/** A binary message: one tag byte, then the payload. */
export function frame(tag: number, payload: ArrayBuffer): ArrayBuffer {
  const out = new Uint8Array(payload.byteLength + 1);
  out[0] = tag;
  out.set(new Uint8Array(payload), 1);
  return out.buffer;
}
