import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EncodedFrame, FrameEncoder } from "./jpeg";
import { language, setLanguage } from "./language";
import { SkyhandClient } from "./session";
import { FakeAudioContext } from "./testing";
import { takeToken } from "./token";

class FakeTrack {
  readyState = "live";
  muted = false;
  stops = 0;
  private listeners: (() => void)[] = [];
  constructor(private settings: MediaTrackSettings = {}) {}
  getSettings() {
    return this.settings;
  }
  addEventListener(_type: "ended", fn: () => void) {
    this.listeners.push(fn);
  }
  stop() {
    this.stops++;
    this.readyState = "ended";
  }
  /** The browser ended it: its own "stop sharing" bar, or an unplugged device. */
  lose() {
    this.readyState = "ended";
    this.listeners.forEach((fn) => fn());
  }
}

const stream = (track: FakeTrack) => ({
  getTracks: () => [track],
  getVideoTracks: () => [track],
  getAudioTracks: () => [track],
});

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  binaryType = "blob";
  sent: (string | ArrayBuffer)[] = [];
  closes = 0;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string | ArrayBuffer) {
    this.sent.push(data);
  }
  close() {
    this.closes++;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
  }
  receive(event: object | ArrayBuffer) {
    this.readyState = 1;
    this.onmessage?.({ data: event instanceof ArrayBuffer ? event : JSON.stringify(event) });
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  get texts() {
    return this.sent.filter((s) => typeof s === "string").map((s) => JSON.parse(s));
  }
  tagged(tag: number) {
    return this.sent.filter((s) => typeof s !== "string" && new Uint8Array(s)[0] === tag);
  }
}

class FakeWorklet {
  static all: FakeWorklet[] = [];
  port = { onmessage: null as ((e: { data: Float32Array }) => void) | null, postMessage: vi.fn() };
  constructor() {
    FakeWorklet.all.push(this);
  }
  connect(to: unknown) {
    return to;
  }
  disconnect() {}
}

const encodedFrame = (): EncodedFrame => ({
  jpeg: new Uint8Array([255, 216, 255]).buffer,
  overview: new Uint8Array([7, 8, 9]).buffer,
});

let screen: FakeTrack;
let mic: FakeTrack;
let now: number;
let location: { hash: string; host: string; pathname: string; search: string };
let storage: Map<string, string>;
let devices: { getDisplayMedia: ReturnType<typeof vi.fn>; getUserMedia: ReturnType<typeof vi.fn> };
let encoder: {
  encode: ReturnType<typeof vi.fn<FrameEncoder["encode"]>>;
  close: ReturnType<typeof vi.fn<FrameEncoder["close"]>>;
};
let level: { status: number; body: object };
let hasKey: boolean; // at the server
let spoken: () => Promise<string>; // the language at the server
let asked: { method: string; body?: string; token: string }[];
let inApp: boolean;
let served: boolean | null; // whether the server captures the screen; null: no answer
let video: { srcObject: unknown; videoWidth: number; videoHeight: number };

beforeEach(() => {
  FakeSocket.all = [];
  FakeWorklet.all = [];
  FakeAudioContext.all = [];
  screen = new FakeTrack({ displaySurface: "monitor" });
  mic = new FakeTrack();
  now = 10_000;
  inApp = false;
  served = false;
  hasKey = true;
  setLanguage("en");
  spoken = async () => "en";
  level = { status: 200, body: { level: "needed", stops: 4 } };
  asked = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const token = (init.headers as Record<string, string>)["X-Skyhand-Token"]!;
    if (url === "/api/screen") {
      expect(token).toBe("tok");
      if (served === null) throw new TypeError("no answer");
      return { ok: true, json: async () => ({ server: served }) };
    }
    if (url === "/api/key") return { status: 200, json: async () => ({ set: hasKey, locked: false }) };
    if (url === "/api/language") {
      return { status: 200, json: async () => ({ language: await spoken() }) };
    }
    asked.push({ method: init.method!, body: init.body as string | undefined, token });
    return { status: level.status, json: async () => level.body };
  });
  location = { hash: "#tok", host: "127.0.0.1:8765", pathname: "/", search: "" };
  storage = new Map();
  devices = {
    getDisplayMedia: vi.fn(async () => stream(screen)),
    getUserMedia: vi.fn(async () => stream(mic)),
  };
  encoder = {
    encode: vi.fn<FrameEncoder["encode"]>(async () => encodedFrame()),
    close: vi.fn<FrameEncoder["close"]>(),
  };
  video = {
    srcObject: null,
    videoWidth: 1920,
    videoHeight: 1080,
    ...{ play: async () => {} },
  };
  vi.stubGlobal("location", location);
  vi.stubGlobal("history", {
    state: null,
    replaceState: (_s: unknown, _t: string, url: string) => {
      location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "";
    },
  });
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  });
  vi.stubGlobal("navigator", { mediaDevices: devices });
  vi.stubGlobal("document", { createElement: () => video });
  vi.stubGlobal("createImageBitmap", async () => ({ close() {} }));
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("AudioWorkletNode", FakeWorklet);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const make = () => new SkyhandClient(() => encoder, () => inApp);
const state = (client: SkyhandClient) => client.getSnapshot().state;
const socket = () => FakeSocket.all.at(-1)!;
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const chunk = async (ms = 40) => {
  now += ms;
  FakeWorklet.all.at(-1)!.port.onmessage?.({ data: new Float32Array(1920).fill(0.5) });
  await flush();
};

async function live(options?: { mic: boolean }) {
  const client = make();
  await client.start(options);
  socket().receive({ type: "status", state: "connected", detail: "" });
  return client;
}

function expectReleased() {
  expect(screen.stops).toBeGreaterThan(0);
  expect(mic.stops).toBeGreaterThan(0);
  expect(FakeAudioContext.all.every((c) => c.closes === 1)).toBe(true);
  expect(FakeSocket.all.every((s) => s.closes > 0 || s.readyState === 3)).toBe(true);
  expect(encoder.close).toHaveBeenCalled();
  expect(video.srcObject).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
}

describe("token", () => {
  it("moves from the hash to sessionStorage", () => {
    expect(takeToken()).toBe("tok");
    expect(location.hash).toBe("");
    expect(takeToken()).toBe("tok");
    location.hash = "#new";
    expect(takeToken()).toBe("new");
  });

  it("is required before anything is captured", async () => {
    location.hash = "";
    const client = make();
    await client.start();
    expect(state(client).phase).toBe("idle");
    expect(state(client).warning).toBeTruthy();
    expect(devices.getDisplayMedia).not.toHaveBeenCalled();
  });
});

describe("start", () => {
  it("asks for the screen first, then the microphone, then connects", async () => {
    const client = make();
    const starting = client.start();
    void client.start(); // a double click
    await starting;
    expect(devices.getDisplayMedia).toHaveBeenCalledTimes(1);
    expect(devices.getDisplayMedia.mock.invocationCallOrder[0]).toBeLessThan(
      devices.getUserMedia.mock.invocationCallOrder[0]!,
    );
    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket().url).toBe("ws://127.0.0.1:8765/ws?token=tok");
    expect(state(client).phase).toBe("starting");
    expect(client.getSnapshot().screen).not.toBeNull();
  });

  it.each(["window", "browser"])("refuses a shared %s", async (displaySurface) => {
    screen = new FakeTrack({ displaySurface });
    const client = make();
    await client.start();
    expect(state(client).phase).toBe("idle");
    expect(state(client).warning).toContain("entire screen");
    expect(screen.stops).toBe(1);
    expect(devices.getUserMedia).not.toHaveBeenCalled();
    expect(FakeSocket.all).toHaveLength(0);
    expect(FakeAudioContext.all.every((c) => c.closes === 1)).toBe(true);
  });

  it("warns when the surface is unknown", async () => {
    screen = new FakeTrack();
    const client = await live();
    expect(state(client).phase).toBe("live");
    expect(state(client).warning).toContain("entire screen");
  });

  it("releases everything when the screen is refused", async () => {
    devices.getDisplayMedia.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    const client = make();
    await expect(client.start()).resolves.toBeUndefined();
    expect(state(client).phase).toBe("idle");
    expect(state(client).warning).toContain("screen sharing");
    expect(devices.getUserMedia).not.toHaveBeenCalled();
    expect(FakeAudioContext.all.every((c) => c.closes === 1)).toBe(true);
    expect(client.getSnapshot().screen).toBeNull();
  });

  it.each(["NotAllowedError", "NotFoundError", "NotReadableError"])(
    "goes on without a microphone after %s, and says so",
    async (name) => {
      devices.getUserMedia.mockRejectedValue(new DOMException("no", name));
      const client = await live();
      expect(state(client)).toMatchObject({ phase: "live", mic: false, warning: null });
      expect(state(client).micProblem?.text).toMatch(/type/);
      expect(client.sendText("chào")).toBe(true);
    },
  );

  it("stops a microphone granted after end()", async () => {
    let grant!: (s: unknown) => void;
    devices.getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
    const client = make();
    const starting = client.start();
    await flush();
    client.end();
    grant(stream(mic));
    await starting;
    expect(mic.stops).toBe(1);
    expect(screen.stops).toBe(1);
    expect(FakeSocket.all).toHaveLength(0);
    expect(FakeAudioContext.all.every((c) => c.closes === 1)).toBe(true);
  });
});

describe("media", () => {
  it("sends nothing until the server accepts, then tagged audio", async () => {
    const client = make();
    await client.start();
    socket().open();
    await chunk();
    expect(socket().sent).toHaveLength(0);
    socket().receive({ type: "status", state: "connecting", detail: "" });
    await chunk();
    const [audio] = socket().tagged(1) as ArrayBuffer[];
    expect(audio!.byteLength).toBe(1 + 640 * 2);
    expect(client.micLevel()).toBeCloseTo(0.5);
    client.end();
    expect(client.micLevel()).toBe(0);
  });

  it("paces frames at least 1.05 s apart from the audio thread", async () => {
    await live();
    const sentAt: number[] = [];
    for (let i = 0; i < 100; i++) {
      const before = socket().tagged(2).length;
      await chunk();
      if (socket().tagged(2).length > before) sentAt.push(now);
    }
    expect(sentAt.length).toBe(4);
    for (let i = 1; i < sentAt.length; i++) {
      expect(sentAt[i]! - sentAt[i - 1]!).toBeGreaterThanOrEqual(1050);
    }
    expect(encoder.encode).toHaveBeenCalledTimes(4);
  });

  // The server compares them before a click, and takes one to belong to the next frame.
  it("sends the small copy of a frame right before it", async () => {
    await live();
    for (let i = 0; i < 60; i++) await chunk();
    const tags = socket()
      .sent.filter((s) => typeof s !== "string")
      .map((s) => new Uint8Array(s as ArrayBuffer)[0])
      .filter((tag) => tag !== 1);
    expect(tags.length).toBeGreaterThan(2);
    expect(tags).toEqual(tags.map((_, i) => (i % 2 ? 2 : 3)));
    expect([...new Uint8Array(socket().tagged(3)[0] as ArrayBuffer)]).toEqual([3, 7, 8, 9]);
  });

  it("offers several frames a second while armed, so one follows each action soon", async () => {
    await live();
    socket().receive({ type: "armed", value: true });
    for (let i = 0; i < 75; i++) await chunk(); // 3 s
    expect(socket().tagged(2)).toHaveLength(25);
    socket().receive({ type: "armed", value: false });
    for (let i = 0; i < 75; i++) await chunk();
    expect(socket().tagged(2).length).toBeLessThanOrEqual(25 + 3);
  });

  it("captures the screen often enough for that", async () => {
    await live();
    expect(devices.getDisplayMedia.mock.calls[0]![0].video.frameRate).toBe(10);
  });

  // The server counts on this to know a frame was grabbed after an action.
  it("grabs no frame until the previous one has been sent", async () => {
    let encoded!: (frame: EncodedFrame) => void;
    encoder.encode.mockImplementationOnce(() => new Promise((resolve) => (encoded = resolve)));
    await live();
    socket().receive({ type: "armed", value: true });
    await chunk();
    await chunk(500);
    expect(encoder.encode).toHaveBeenCalledTimes(1);
    encoded(encodedFrame());
    await flush();
    expect(socket().tagged(2)).toHaveLength(1);
    await chunk(500);
    expect(encoder.encode).toHaveBeenCalledTimes(2);
  });

  it("skips media while the socket is backed up", async () => {
    await live();
    socket().bufferedAmount = 256 * 1024 + 1;
    await chunk();
    expect(socket().sent).toHaveLength(0);
    expect(encoder.encode).not.toHaveBeenCalled();
  });

  it("sends no frame while the capture is stalled, and says so if it lasts", async () => {
    const client = await live();
    await chunk(1100);
    const sent = socket().tagged(2).length;
    expect(sent).toBeGreaterThan(0);
    screen.muted = true; // the video element still holds the last picture
    await chunk(1100);
    expect(state(client).warning).toBeNull();
    for (let i = 0; i < 3; i++) await chunk(1100);
    expect(socket().tagged(2)).toHaveLength(sent);
    expect(state(client).warning).toMatch(/picture of the screen/);
    screen.muted = false;
    await chunk(1100);
    expect(socket().tagged(2)).toHaveLength(sent + 1);
    expect(state(client).warning).toBeNull();
  });

  it("survives a failing encoder", async () => {
    encoder.encode.mockRejectedValueOnce(new Error("boom"));
    await live();
    await chunk();
    await chunk(1100);
    expect(socket().tagged(2)).toHaveLength(1);
  });

  it("warns after 3 frames in a row fail, until one works", async () => {
    encoder.encode.mockRejectedValue(new Error("boom"));
    const client = await live();
    await chunk();
    await chunk(1100);
    expect(state(client).warning).toBeNull();
    await chunk(1100);
    expect(state(client).warning).toContain("picture of the screen");
    encoder.encode.mockResolvedValue(encodedFrame());
    await chunk(1100);
    expect(state(client).warning).toBeNull();
  });

  it("waits as long for the warning when frames are offered faster", async () => {
    encoder.encode.mockRejectedValue(new Error("boom"));
    const client = await live();
    socket().receive({ type: "armed", value: true });
    for (let i = 0; i < 45; i++) await chunk(); // under 2 s of failures
    expect(encoder.encode.mock.calls.length).toBeGreaterThan(3);
    expect(state(client).warning).toBeNull();
    for (let i = 0; i < 15; i++) await chunk();
    expect(state(client).warning).toContain("picture of the screen");
  });

  it("counts only failures in a row", async () => {
    const client = await live();
    for (let i = 0; i < 6; i++) {
      if (i % 3 !== 2) encoder.encode.mockRejectedValueOnce(new Error("boom"));
      await chunk(1100);
    }
    expect(state(client).warning).toBeNull();
  });

  it("does not encode a frame grabbed for a session that has ended", async () => {
    let grabbed!: (bitmap: unknown) => void;
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", () => new Promise((resolve) => (grabbed = resolve)));
    const client = await live();
    await chunk();
    client.end();
    grabbed({ close });
    await flush();
    expect(encoder.encode).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it("resumes the capture context if the browser suspends it", async () => {
    await live();
    const audio = FakeAudioContext.all[0]!;
    audio.state = "suspended";
    audio.onstatechange?.();
    expect(audio.state).toBe("running");
  });

  it("plays audio and flushes it on interrupted", async () => {
    await live();
    socket().receive(new Int16Array(100).buffer);
    const output = FakeAudioContext.all.flatMap((c) => c.sources);
    expect(output).toHaveLength(1);
    socket().receive({ type: "interrupted" });
    expect(output[0]!.stopped).toBe(true);
  });
});

describe("ending", () => {
  it("sends stop and releases everything", async () => {
    const client = await live();
    const worklet = FakeWorklet.all[0]!;
    client.end();
    client.end();
    expect(socket().texts).toEqual([{ type: "stop" }]);
    expect(state(client).phase).toBe("ended");
    expect(client.getSnapshot().screen).toBeNull();
    expect(worklet.port.postMessage).toHaveBeenCalledWith("stop");
    expectReleased();
    expect(socket().onmessage).toBeNull();
    expect(worklet.port.onmessage).toBeNull();
  });

  it.each([
    ["screen", () => screen.lose()],
    ["microphone", () => mic.lose()],
  ])("ends when the %s goes away", async (_, lose) => {
    const client = await live();
    lose();
    expect(socket().texts).toContainEqual({ type: "stop" });
    expect(state(client).phase).toBe("ended");
    expect(state(client).detail).toBeTruthy();
    expectReleased();
  });

  it("ends when the socket closes", async () => {
    const client = await live();
    socket().drop(1011);
    expect(state(client).phase).toBe("ended");
    expect(state(client).detail).toBeTruthy();
    expectReleased();
  });

  it.each([
    ["idle", /nothing for 5 minutes/],
    ["suspend", /asleep/],
    ["lock", /locked/],
  ])("says why a session ended by itself, and starts nothing again: %s", async (reason, words) => {
    const client = await live();
    const { length } = FakeSocket.all;
    socket().receive({ type: "session_ended", reason, minutes: 5 });
    expect(state(client)).toMatchObject({ phase: "ended", armed: false, confirm: null });
    expect(state(client).detail).toMatch(words);
    expect(mic.readyState).toBe("ended");
    expect(FakeSocket.all).toHaveLength(length);
    expect(socket().closes).toBe(1);
  });

  it("ends on a fatal server error, keeping its detail", async () => {
    const client = await live();
    socket().receive({ type: "status", state: "error", detail: "ClientError 429" });
    expect(state(client)).toMatchObject({ phase: "ended", status: "error" });
    expect(state(client).detail).toBe("ClientError 429");
    expectReleased();
  });

  it("can start again", async () => {
    const client = await live();
    client.end();
    screen = new FakeTrack({ displaySurface: "monitor" });
    mic = new FakeTrack();
    await client.start();
    socket().receive({ type: "status", state: "connected", detail: "" });
    expect(state(client).phase).toBe("live");
    await chunk();
    expect(socket().tagged(1)).toHaveLength(1);
    expect(FakeSocket.all).toHaveLength(2);
  });
});

describe("refused connections", () => {
  it("retries 1013 with backoff, then gives up", async () => {
    const client = make();
    await client.start();
    for (const delay of [500, 1000, 2000, 4000, 8000]) {
      const count = FakeSocket.all.length;
      socket().open();
      socket().drop(1013);
      vi.advanceTimersByTime(delay - 1);
      expect(FakeSocket.all).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(count + 1);
    }
    socket().drop(1013);
    expect(state(client).phase).toBe("ended");
    expectReleased();
  });

  it("cancels the retry on end()", async () => {
    const client = make();
    await client.start();
    socket().drop(1013);
    client.end();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expectReleased();
  });

  it("does not retry a failed handshake (1006)", async () => {
    const client = make();
    await client.start();
    socket().drop(1006);
    expect(state(client).phase).toBe("ended");
    expect(state(client).detail).toContain("link");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("controls", () => {
  const request = { type: "confirm_request", id: "c1", name: "press_keys", args: {}, code: "5", voice: true };

  it("sends arm and stop, trusting only the server about armed", async () => {
    const client = await live();
    client.arm();
    expect(state(client).armed).toBe(false);
    socket().receive({ type: "armed", value: true });
    expect(state(client).armed).toBe(true);
    client.stop();
    expect(state(client).armed).toBe(false);
    expect(socket().texts).toEqual([{ type: "arm" }, { type: "stop", by: "button" }]);
  });

  describe("with a second monitor", () => {
    let extended: boolean;
    let plug: () => void;
    beforeEach(() => {
      extended = false;
      const display = new EventTarget();
      Object.defineProperty(display, "isExtended", { get: () => extended });
      vi.stubGlobal("screen", display);
      plug = () => {
        extended = true;
        display.dispatchEvent(new Event("change"));
      };
    });

    it("does not arm, and says why each time", async () => {
      const client = await live();
      extended = true;
      client.arm();
      expect(socket().texts).toEqual([]);
      const first = state(client).armProblem;
      expect(first?.text).toMatch(/only one screen/);
      client.arm();
      expect(state(client).armProblem).not.toBe(first); // shown again if it was closed
      extended = false;
      client.arm();
      expect(socket().texts).toEqual([{ type: "arm" }]);
      expect(state(client).armProblem).toBeNull();
    });

    it("disarms when one is plugged in", async () => {
      const client = await live();
      client.arm();
      socket().receive({ type: "armed", value: true });
      plug();
      expect(socket().texts).toEqual([{ type: "arm" }, { type: "stop", by: "monitor" }]);
      expect(state(client).armed).toBe(false);
      expect(state(client).armProblem?.text).toMatch(/only one screen/);
    });

    it("stops an arm on its way too, and no longer listens after the session", async () => {
      const client = await live();
      client.arm();
      plug();
      expect(socket().texts).toEqual([{ type: "arm" }, { type: "stop", by: "monitor" }]);
      client.end();
      const sent = socket().texts.length;
      plug();
      expect(socket().texts).toHaveLength(sent);
    });
  });

  it("does not send arm when already armed", async () => {
    const client = await live();
    socket().receive({ type: "armed", value: true });
    client.arm();
    expect(socket().texts).toEqual([]);
  });

  it("counts down only after a click on Allow", async () => {
    const client = await live();
    socket().receive(request);
    client.confirm("other", true);
    client.confirm("c1", true);
    client.confirm("c1", true);
    expect(socket().texts).toEqual([{ type: "confirm", id: "c1", allow: true }]);
    socket().receive({ type: "confirm_closed", id: "c1", allowed: true });
    expect(state(client).confirm?.decision).toBe("countdown");
    client.confirm("c1", false); // only STOP can still cancel it
    expect(socket().texts.at(-1)).toEqual({ type: "stop", by: "button" });
    expect(state(client).confirm).toBeNull();
  });

  it("denies", async () => {
    const client = await live();
    socket().receive(request);
    client.confirm("c1", false);
    expect(socket().texts).toEqual([{ type: "confirm", id: "c1", allow: false }]);
    expect(state(client).confirm).toBeNull();
  });

  it("does not count down when the click could not be sent", async () => {
    const client = await live();
    socket().receive(request);
    socket().readyState = 2;
    client.confirm("c1", true);
    expect(state(client).confirm?.decision).toBe("pending");
  });

  it("notifies subscribers until they leave", async () => {
    const client = make();
    const seen = vi.fn();
    const leave = client.subscribe(seen);
    await client.start();
    expect(seen).toHaveBeenCalled();
    leave();
    seen.mockClear();
    client.end();
    expect(seen).not.toHaveBeenCalled();
  });
});

describe("microphone and speaker", () => {
  const silent = (message: unknown) => new Uint8Array(message as ArrayBuffer).slice(1).every((b) => b === 0);

  /** Press the switch, which the server lets through. */
  const setMic = (client: SkyhandClient, on: boolean) => {
    client.setMic(on);
    socket().receive({ type: "mic_answer", on, allowed: true });
  };

  it("does not change the microphone before the server allows it, or if it does not", async () => {
    for (const on of [true, false]) {
      const client = await live({ mic: !on });
      const asked = devices.getUserMedia.mock.calls.length;
      const { stops } = mic;
      client.setMic(on);
      await flush();
      expect(socket().texts).toEqual([{ type: "mic", on }]);
      expect(state(client).mic).toBe(!on);
      socket().receive({ type: "mic_answer", on, allowed: false });
      await flush();
      expect(state(client).mic).toBe(!on);
      expect(state(client).micProblem?.text).toMatch(/is working/);
      expect(devices.getUserMedia).toHaveBeenCalledTimes(asked);
      expect(mic.stops).toBe(stops);
      setMic(client, on);
      await flush();
      expect(state(client)).toMatchObject({ mic: on, micProblem: null });
      client.end();
    }
  });

  it("starts without asking for the microphone, still sending frames", async () => {
    const client = await live({ mic: false });
    expect(devices.getUserMedia).not.toHaveBeenCalled();
    expect(state(client)).toMatchObject({ phase: "live", mic: false, micProblem: null });
    await chunk();
    expect(socket().tagged(1)).toHaveLength(0);
    expect(socket().tagged(2)).toHaveLength(1);
    expect(client.micLevel()).toBe(0);
  });

  it("lets go of the microphone when turned off, after a second of silence", async () => {
    const client = await live();
    await chunk();
    setMic(client, false);
    expect(mic.stops).toBe(1);
    expect(state(client).mic).toBe(false);
    for (let i = 0; i < 60; i++) await chunk();
    // The model only answers speech cut off by this if it hears it end.
    const [first, ...rest] = socket().tagged(1);
    expect(silent(first)).toBe(false);
    expect(rest).toHaveLength(25);
    expect(rest.every(silent)).toBe(true);
    expect(client.micLevel()).toBe(0);
    expect(state(client).phase).toBe("live");
  });

  it("does not end when a microphone it let go of ends", async () => {
    const client = await live();
    setMic(client, false);
    mic.lose();
    expect(state(client).phase).toBe("live");
  });

  it("asks for it when turned on, once", async () => {
    const client = await live({ mic: false });
    setMic(client, true);
    setMic(client, true);
    expect(state(client).mic).toBe(false); // not before it is there
    await flush();
    expect(devices.getUserMedia).toHaveBeenCalledTimes(1);
    expect(state(client).mic).toBe(true);
    await chunk();
    expect(silent(socket().tagged(1)[0])).toBe(false);
    client.end();
    expectReleased();
  });

  it("stays off when it is refused, and can be asked for again", async () => {
    const client = await live({ mic: false });
    devices.getUserMedia.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    setMic(client, true);
    await flush();
    expect(state(client)).toMatchObject({ phase: "live", mic: false });
    expect(state(client).micProblem).toBeTruthy();
    setMic(client, true);
    await flush();
    expect(state(client)).toMatchObject({ mic: true, micProblem: null });
  });

  it.each(["setMic", "end"] as const)("drops one granted after %s", async (how) => {
    const client = await live({ mic: false });
    let grant!: (s: unknown) => void;
    devices.getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
    setMic(client, true);
    if (how === "end") client.end();
    else setMic(client, false);
    grant(stream(mic));
    await flush();
    expect(mic.stops).toBe(1);
    expect(state(client).mic).toBe(false);
  });

  it("does nothing without a session", () => {
    const client = make();
    client.setMic(false);
    client.setMic(true);
    expect(devices.getUserMedia).not.toHaveBeenCalled();
    expect(state(client).mic).toBe(true);
  });

  it("mutes the model, in the next session too", async () => {
    const client = await live();
    const gain = () => FakeAudioContext.all.at(-1)!.gains[0]!.gain.value; // the player's context
    const setSpeaker = (on: boolean) => {
      client.setSpeaker(on);
      socket().receive({ type: "speaker_answer", on, allowed: true });
    };
    setSpeaker(false);
    expect(gain()).toBe(0);
    client.end();
    await client.start();
    expect(gain()).toBe(0);
    setSpeaker(true);
    expect(gain()).toBe(1);
    expect(state(client).speaker).toBe(true);
  });

  it("does not change the speaker in a session unless the server allows it", async () => {
    const client = await live();
    const gain = () => FakeAudioContext.all.at(-1)!.gains[0]!.gain.value;
    client.setSpeaker(false);
    expect(socket().texts).toEqual([{ type: "speaker", on: false }]);
    expect([gain(), state(client).speaker]).toEqual([1, true]);
    socket().receive({ type: "speaker_answer", on: false, allowed: false });
    expect([gain(), state(client).speaker]).toEqual([1, true]);
    expect(state(client).speakerProblem?.text).toMatch(/speaker.*is working/);
    client.setSpeaker(false);
    socket().receive({ type: "speaker_answer", on: false, allowed: true });
    expect([gain(), state(client).speaker]).toEqual([0, false]);
    expect(state(client).speakerProblem).toBeNull();
  });

  it("changes the speaker at once without a session, when no model is acting", async () => {
    const client = await live();
    client.end();
    client.setSpeaker(false);
    expect(state(client).speaker).toBe(false);
  });
});

describe("typed messages", () => {
  const text = (value: string) => ({ type: "text", text: value });

  it("sends trimmed text and waits for the answer", async () => {
    const client = await live();
    expect(client.sendText("  mở tệp\n")).toBe(true);
    expect(client.sendText("nữa")).toBe(false);
    expect(socket().texts).toEqual([text("mở tệp")]);
    socket().receive({ type: "transcript", who: "user", text: "mở tệp", typed: true });
    expect(client.sendText("nữa")).toBe(true);
  });

  it("never repeats a refused message", async () => {
    const client = await live();
    client.sendText("mở tệp");
    socket().receive({ type: "text_refused", reason: "busy" });
    expect(state(client).refusal).toBeTruthy();
    socket().receive({ type: "status", state: "reconnecting", detail: "" });
    socket().receive({ type: "status", state: "connected", detail: "" });
    vi.advanceTimersByTime(60_000);
    for (let i = 0; i < 60; i++) await chunk();
    expect(socket().texts).toEqual([text("mở tệp")]);
  });

  // The server answers none of these, so they would wait for ever.
  it.each(["", " \n", "\u0085\u200b", "a\ud800", "a".repeat(2001)])("does not send %j", async (value) => {
    const client = await live();
    expect(client.sendText(value)).toBe(false);
    expect(socket().texts).toEqual([]);
  });

  it("counts characters as the server does", async () => {
    const client = await live();
    expect(client.sendText("😀".repeat(2000))).toBe(true);
  });

  it("says so when there is no connection to send it on", async () => {
    const client = make();
    expect(client.sendText("a")).toBe(false);
    expect(state(client).refusal?.text).toMatch(/Not sent/);
    await client.start();
    socket().open(); // the server has not accepted it yet
    expect(client.sendText("a")).toBe(false);
    expect(socket().texts).toEqual([]);
  });

  it("can send while the model is reconnecting, as a typed stop still counts", async () => {
    const client = await live();
    socket().receive({ type: "status", state: "reconnecting", detail: "" });
    expect(client.sendText("dừng")).toBe(true);
  });
});

describe("the permission level", () => {
  const full = () => (level = { status: 200, body: { level: "full", saved: true, stops: 4 } });

  it("is read from the server, and asked for there", async () => {
    const client = await live();
    expect(state(client).level).toBe("needed");
    full();
    await client.setLevel("full");
    expect(asked.at(-1)).toEqual({ method: "PUT", body: '{"level":"full"}', token: "tok" });
    expect(state(client)).toMatchObject({ level: "full", levelProblem: null });
    client.end();
    expect(state(client).level).toBe("full");
    socket().receive({ type: "level", level: "ask" });
  });

  it.each([
    [409, { ok: false }, "needed", /has just acted/],
    [503, {}, "needed", /cannot reach/],
    [200, { level: "full", saved: false }, "full", /not saved/],
  ])("says so on %s %o", async (status, body, holds, problem) => {
    const client = await live();
    level = { status, body };
    await client.setLevel("full");
    expect(state(client).level).toBe(holds);
    expect(state(client).levelProblem?.text).toMatch(problem);
  });

  it("follows a change made elsewhere", async () => {
    const client = await live();
    socket().receive({ type: "level", level: "ask" });
    expect(state(client).level).toBe("ask");
  });

  it("learns the language of the server before it connects", async () => {
    let answer = (_language: string) => {};
    spoken = () => new Promise((resolve) => (answer = resolve));
    const client = new SkyhandClient(() => encoder);
    const started = client.start();
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(FakeSocket.all).toEqual([]);
    answer("vi");
    await started;
    expect(FakeSocket.all).toHaveLength(1);
    expect(language()).toBe("vi");
    client.sendText("a");
    expect(state(client).refusal?.text).toMatch(/Chưa gửi/);
  });

  it("pauses control for the choice", async () => {
    const client = await live();
    socket().receive({ type: "armed", value: true });
    client.pause();
    expect(state(client).armed).toBe(false);
    client.resume();
    expect(state(client).armed).toBe(false); // the server decides
    expect(socket().texts).toEqual([{ type: "pause" }, { type: "resume" }]);
  });

  const connected = { type: "status", state: "connected", detail: "" };

  it("turns control on by itself in full, once in each session", async () => {
    full();
    const client = make();
    await client.start();
    socket().receive({ type: "status", state: "connecting", detail: "" });
    expect(socket().texts).toEqual([]);
    socket().receive(connected);
    expect(socket().texts).toEqual([{ type: "arm", stops: 4 }]);
    socket().receive({ type: "armed", value: true });
    client.stop();
    socket().receive({ type: "armed", value: false });
    socket().receive({ type: "status", state: "reconnecting", detail: "" });
    socket().receive(connected);
    expect(socket().texts).toHaveLength(2);
    client.end();
    await client.start();
    socket().receive(connected);
    expect(socket().texts).toEqual([{ type: "arm", stops: 4 }]);
  });

  it.each([
    ["STOP on the page", (client: SkyhandClient) => client.stop()],
    ["a stop from elsewhere", () => socket().receive({ type: "armed", value: false })],
  ])("does not turn it on after %s, even before the connection", async (_, stop) => {
    full();
    const client = make();
    await client.start();
    socket().receive({ type: "status", state: "connecting", detail: "" });
    stop(client);
    socket().receive(connected);
    expect(socket().texts).not.toContainEqual({ type: "arm", stops: 4 });
  });

  it("counts the stops from the click on Start, before the screen is picked", async () => {
    full();
    let pick!: (s: unknown) => void;
    devices.getDisplayMedia.mockReturnValue(new Promise((resolve) => (pick = resolve)));
    const client = make();
    const starting = client.start();
    await flush();
    level = { status: 200, body: { level: "full", stops: 5 } }; // the tray's STOP
    pick(stream(screen));
    await starting;
    socket().receive(connected);
    expect(socket().texts).toEqual([{ type: "arm", stops: 4 }]); // which the server refuses
  });

  it("does not turn it on when the server did not say", async () => {
    level = { status: 503, body: {} };
    const client = make();
    await client.start();
    socket().receive({ type: "level", level: "full" });
    socket().receive(connected);
    expect(socket().texts).toEqual([]);
  });

  it.each(["ask", "needed"])("leaves control off in %s", async (value) => {
    level = { status: 200, body: { level: value } };
    await live();
    expect(socket().texts).toEqual([]);
  });

  it("does not turn it on with a second monitor", async () => {
    full();
    vi.stubGlobal("screen", Object.assign(new EventTarget(), { isExtended: true }));
    const client = await live();
    expect(socket().texts).toEqual([]);
    expect(state(client).armProblem?.text).toMatch(/only one screen/);
  });
});

describe("the screen in the desktop app", () => {
  beforeEach(() => void (inApp = true));

  it("is asked for once, and nothing of it is sent between sessions", async () => {
    const client = await live();
    const first = socket();
    await chunk(1100);
    client.end();
    expect(screen.stops).toBe(0);
    expect(mic.stops).toBe(1);
    expect(client.getSnapshot().screen).toBeNull();
    expect(state(client)).toMatchObject({ phase: "ended", sharing: true });
    expect(FakeWorklet.all[0]!.port.onmessage).toBeNull(); // it paced the frames
    const [sent, encoded] = [first.sent.length, encoder.encode.mock.calls.length];
    await flush();
    expect([first.sent.length, encoder.encode.mock.calls.length]).toEqual([sent, encoded]);
    expect(first.closes).toBe(1);

    await client.start();
    socket().receive({ type: "status", state: "connected", detail: "" });
    await chunk(1100);
    expect(socket()).not.toBe(first);
    expect(socket().tagged(2)).toHaveLength(1);
    expect(devices.getDisplayMedia).toHaveBeenCalledOnce();
    expect(client.getSnapshot().screen).not.toBeNull();
  });

  it("can be let go of, which ends the session", async () => {
    const client = await live();
    client.stopSharing();
    expect(state(client)).toMatchObject({ phase: "ended", sharing: false });
    expectReleased();
    screen = new FakeTrack({ displaySurface: "monitor" });
    await client.start();
    expect(devices.getDisplayMedia).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])("is asked for again once the desktop has ended it, in a session: %s", async (during) => {
    const client = await live();
    if (!during) client.end();
    screen.lose();
    expect(state(client)).toMatchObject({ phase: "ended", sharing: false });
    expect(state(client).detail).toBe(during ? "Screen sharing has stopped." : "");
    screen = new FakeTrack({ displaySurface: "monitor" });
    mic = new FakeTrack();
    await client.start();
    expect(devices.getDisplayMedia).toHaveBeenCalledTimes(2);
    expect(state(client).sharing).toBe(true);
  });

  it("is let go of when a window was picked, or the session ended meanwhile", async () => {
    screen = new FakeTrack({ displaySurface: "window" });
    const client = make();
    await client.start();
    expect(screen.stops).toBe(1);
    expect(state(client)).toMatchObject({ phase: "idle", sharing: false });
  });
});

describe("a screen that the server captures", () => {
  const seen = { type: "screen", watching: true, many: false };
  beforeEach(() => {
    inApp = served = true;
  });

  it("is never asked for, and leaves the pictures to the server", async () => {
    const client = await live();
    expect(socket().url).toBe("ws://127.0.0.1:8765/ws?token=tok&screen=server");
    for (let i = 0; i < 60; i++) await chunk();
    expect(devices.getDisplayMedia).not.toHaveBeenCalled();
    expect(encoder.encode).not.toHaveBeenCalled();
    expect([socket().tagged(2), socket().tagged(3)]).toEqual([[], []]);
    expect(client.getSnapshot().screen).toBeNull();
    client.end();
    expect(state(client).sharing).toBe(false);
    await client.start();
    expect(devices.getDisplayMedia).not.toHaveBeenCalled();
  });

  it("is asked to look as often as frames were sent", async () => {
    const client = await live();
    for (let i = 0; i < 100; i++) await chunk();
    expect(socket().tagged(4)).toHaveLength(4);
    expect((socket().tagged(4)[0] as ArrayBuffer).byteLength).toBe(1);
    socket().receive({ type: "armed", value: true });
    for (let i = 0; i < 75; i++) await chunk();
    expect(socket().tagged(4)).toHaveLength(4 + 25);
    const first = socket();
    client.end();
    const sent = first.sent.length;
    await chunk(2000);
    expect(first.sent).toHaveLength(sent);
  });

  it("asks for nothing while the connection is backed up", async () => {
    await live();
    socket().bufferedAmount = 1 << 20;
    await chunk(2000);
    expect(socket().tagged(4)).toHaveLength(0);
  });

  it("is said to be watched only while it is", async () => {
    const client = await live();
    expect(state(client)).toMatchObject({ served: true, watching: false });
    socket().receive(seen);
    expect(state(client).watching).toBe(true);
    socket().receive({ ...seen, watching: false });
    expect(state(client).watching).toBe(false);
    expect(state(client).warning).toContain("cannot be sent");
    socket().receive(seen);
    expect(state(client)).toMatchObject({ watching: true, warning: null });
    client.end();
    expect(state(client).watching).toBe(false);
  });

  it("shows the picture that comes with a request", async () => {
    const client = await live();
    const request = { type: "confirm_request", id: "c", name: "click", args: {}, code: "2", voice: true };
    socket().receive({ ...request, jpeg: btoa("\xff\xd8\xff") });
    const { picture } = state(client).confirm!;
    expect([...new Uint8Array(await picture!.arrayBuffer())]).toEqual([255, 216, 255]);
    socket().receive({ ...request, jpeg: "%" });
    expect(state(client).confirm!.picture).toBeNull();
  });

  it("allows control with a second monitor that the server can work on", async () => {
    const display = Object.assign(new EventTarget(), { isExtended: true });
    vi.stubGlobal("screen", display);
    const client = await live();
    socket().receive(seen);
    client.arm();
    expect(socket().texts).toEqual([{ type: "arm" }]);
    socket().receive({ type: "armed", value: true });
    display.dispatchEvent(new Event("change"));
    expect(socket().texts).toEqual([{ type: "arm" }]); // the server turns it off itself
    expect(state(client).armed).toBe(true);
  });

  it("allows no control with several monitors that the server cannot tell apart", async () => {
    const client = await live();
    client.arm();
    socket().receive({ type: "armed", value: true });
    socket().receive({ ...seen, many: true });
    expect(state(client).armed).toBe(false);
    expect(state(client).armProblem?.text).toMatch(/only one screen/);
    const sent = socket().texts.length;
    client.arm();
    expect(socket().texts).toHaveLength(sent);
    socket().receive(seen);
    client.arm();
    expect(socket().texts.at(-1)).toEqual({ type: "arm" });
  });

  it("is not asked for either when the server does not say", async () => {
    served = null;
    const client = make();
    await client.start();
    expect(devices.getDisplayMedia).not.toHaveBeenCalled();
    expect(state(client)).toMatchObject({ phase: "idle", failures: 1 });
    expect(state(client).warning).toContain("Cannot connect");
    expect(FakeAudioContext.all.every((c) => c.closes === 1)).toBe(true);
  });

  it("is captured by the page in a browser", async () => {
    inApp = false;
    await live();
    expect(devices.getDisplayMedia).toHaveBeenCalledOnce();
    expect(socket().url).not.toContain("screen=");
  });

  it("is not shared by the page any more once the server can", async () => {
    served = false;
    const client = await live();
    client.end();
    expect(state(client).sharing).toBe(true);
    served = true;
    await client.start();
    expect(state(client).sharing).toBe(false);
    expect(screen.stops).toBe(1);
  });
});

describe("targets", () => {
  const ask = (frame?: number) => ({
    type: "confirm_request",
    id: `r${frame}`,
    name: "click",
    args: { x: 1, y: 2 },
    code: "2",
    voice: true,
    frame,
  });

  it("shows the very frame the server names, or says that it has gone", async () => {
    let n = 0;
    encoder.encode.mockImplementation(async () => ({
      jpeg: new Uint8Array([++n]).buffer,
      overview: new Uint8Array(1).buffer,
    }));
    const client = await live();
    socket().receive({ type: "armed", value: true });
    for (let i = 0; i < 30; i++) await chunk();
    const picture = async () => {
      const blob = state(client).confirm!.picture;
      return blob && [...new Uint8Array(await blob.arrayBuffer())];
    };
    socket().receive(ask(9));
    expect(await picture()).toEqual([9]);
    socket().receive(ask(1));
    expect(await picture()).toBeNull();
    socket().receive(ask());
    expect(state(client).confirm).not.toHaveProperty("picture");
  });

  it("counts only the frames that were sent, from 1 on each connection", async () => {
    const client = make();
    await client.start();
    socket().receive({ type: "status", state: "connecting", detail: "" });
    encoder.encode.mockRejectedValueOnce(new Error("boom"));
    await chunk(1100);
    await chunk(1100);
    socket().receive(ask(1));
    expect(state(client).confirm!.picture).toBeInstanceOf(Blob);
  });
});

it("without a key Start only says so, until one has been added", async () => {
  hasKey = false;
  const client = new SkyhandClient();
  await client.loadKey();
  await client.start();
  expect(client.getSnapshot().state).toMatchObject({ phase: "idle", hasKey: false, keyWanted: 1 });
  expect(devices.getDisplayMedia).not.toHaveBeenCalled();
  hasKey = true; // in another tab
  void client.start();
  await vi.waitFor(() => expect(devices.getDisplayMedia).toHaveBeenCalled());
  expect(client.getSnapshot().state.keyWanted).toBe(1);
  client.end();
});
