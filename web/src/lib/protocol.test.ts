import { describe, expect, it } from "vitest";
import { frame, parseEvent } from "./protocol";

describe("frame", () => {
  it("prefixes the tag", () => {
    const out = new Uint8Array(frame(2, new Uint8Array([7, 8]).buffer));
    expect([...out]).toEqual([2, 7, 8]);
  });
});

describe("parseEvent", () => {
  const valid = [
    { type: "transcript", who: "user", text: "a" },
    { type: "transcript", who: "user", text: "a", typed: true },
    { type: "turn_complete" },
    { type: "interrupted" },
    { type: "action", id: "1", name: "click", args: { x: 1 }, result: { ok: true } },
    { type: "action", id: "1", name: "click", args: {}, result: { error: "busy" } },
    { type: "action", id: "1", name: "open_app", args: {}, result: { ok: true, window: "active" } },
    { type: "status", state: "connected", detail: "" },
    { type: "armed", value: true },
    { type: "acting", value: true },
    { type: "stop_button", shown: false },
    { type: "confirm_request", id: "1", name: "press_keys", args: { keys: ["enter"] }, code: "5", voice: true },
    { type: "confirm_request", id: "1", name: "a", args: {}, code: "5", voice: true, typed: ["ls"] },
    { type: "confirm_request", id: "1", name: "a", args: {}, code: "5", voice: true, typed_before: ["ls"], typed_edited: true },
    { type: "confirm_voice", id: "1", state: "off" },
    { type: "confirm_voice", id: "1", state: "repeat" },
    { type: "confirm_closed", id: "1", allowed: false },
    { type: "text_refused", reason: "busy" },
    { type: "mic_answer", on: true, allowed: false },
    { type: "speaker_answer", on: true, allowed: false },
    { type: "text_refused", reason: "echo" },
    { type: "confirm_request", id: "1", name: "click", args: { x: 1 }, code: "5", voice: true, frame: 3 },
    { type: "confirm_request", id: "1", name: "click", args: { x: 1 }, code: "5", voice: true, jpeg: "/9j/" },
    { type: "screen", watching: true, many: false },
    { type: "level", level: "full" },
    { type: "confirm_done", id: "c" },
    { type: "warning", code: "history" },
    { type: "session_ended", reason: "idle", minutes: 5 },
    { type: "session_ended", reason: "suspend", minutes: 0 },
    { type: "session_ended", reason: "lock", minutes: 0 },
    { type: "warning", code: "windows" },
    { type: "warning", code: "monitors" },
    { type: "warning", code: "lock" },
  ];
  it.each(valid)("accepts $type", (event) => {
    expect(parseEvent(JSON.stringify(event))).toEqual(event);
  });

  it.each([
    "not json",
    "null",
    "[]",
    '"x"',
    '{"type":"nope"}',
    '{"type":"__proto__"}',
    '{"type":"toString"}',
    '{"type":"transcript","who":"root","text":"a"}',
    '{"type":"transcript","who":"user","text":1}',
    '{"type":"transcript","who":"user","text":"a","typed":"yes"}',
    '{"type":"status","state":"weird","detail":""}',
    '{"type":"armed","value":"yes"}',
    '{"type":"acting","value":1}',
    '{"type":"stop_button"}',
    '{"type":"action","id":"1","name":"click","args":[],"result":{"ok":true}}',
    '{"type":"action","id":"1","name":"click","args":{},"result":{}}',
    '{"type":"action","id":"1","name":"click","args":{},"result":{"ok":true,"error":{"toString":null}}}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":5}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5"}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":1}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"typed":"ls"}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"typed":[1]}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"typed_before":[1]}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"typed_edited":1}',
    '{"type":"confirm_voice","id":"1","state":"on"}',
    '{"type":"confirm_voice","state":"off"}',
    '{"type":"confirm_closed","id":"1"}',
    '{"type":"mic_answer","on":true}',
    '{"type":"speaker_answer","on":true}',
    '{"type":"mic_answer","on":1,"allowed":true}',
    '{"type":"text_refused"}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"frame":"3"}',
    '{"type":"confirm_request","id":"1","name":"a","args":{},"code":"5","voice":true,"jpeg":3}',
    '{"type":"screen","watching":true}',
    '{"type":"screen","watching":1,"many":false}',
    '{"type":"level"}',
    '{"type":"level","level":"FULL"}',
    '{"type":"confirm_done"}',
    '{"type":"text_refused","reason":"other"}',
    '{"type":"warning"}',
    '{"type":"session_ended","reason":"other","minutes":5}',
    '{"type":"session_ended","reason":"idle"}',
    '{"type":"warning","code":"other"}',
    '{"type":"warning","warning":"text"}',
  ])("rejects %s", (data) => {
    expect(parseEvent(data)).toBeNull();
  });
});
