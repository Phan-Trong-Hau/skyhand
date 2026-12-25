/**
 * Dev builds only: the window fed with made-up events, for work on its looks.
 * `?demo` plays a session after Start; `?demo=<scene>` opens on one still scene.
 * The history button reads made-up sessions; `&history=empty` or `=error` for the rest.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Window } from "./App";
import type { Level } from "./lib/level";
import { messageText, type ServerEvent, type Who } from "./lib/protocol";
import { type AppState, initialState, type LocalEvent, reduce } from "./lib/store";
import type { Session } from "./lib/useSkyhand";

type Event = ServerEvent | LocalEvent;

const say = (who: Who, text: string): Event[] => [
  { type: "transcript", who, text },
  { type: "turn_complete" },
];
let calls = 0;
/** A made-up screen: a list of mails, folders and a message with its buttons. */
const mail = await new Promise<Blob | null>((done) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1536, height: 864 });
  const ctx = canvas.getContext("2d")!;
  const box = (color: string, ...at: [number, number, number, number]) => {
    ctx.fillStyle = color;
    ctx.fillRect(...at);
  };
  const write = (text: string, x: number, y: number, color = "#222", font = "20px sans-serif") => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(text, x, y);
  };
  box("#f3f4f7", 0, 0, 1536, 864);
  box("#dfe5ee", 0, 0, 260, 864);
  ["Hộp thư đến", "Đã gửi", "Thư nháp", "Lưu trữ", "Thùng rác"].forEach((name, i) =>
    write(name, 60, 120 + i * 122),
  );
  ["Hoá đơn tháng 12", "Lịch họp tuần sau", "Ảnh chuyến đi Đà Lạt"].forEach((name, i) => {
    box("#fff", 290, 190 + i * 74, 420, 62);
    write(name, 310, 228 + i * 74);
  });
  box("#fff", 740, 60, 760, 700);
  write("Gửi: Lan", 780, 120, "#222", "bold 24px sans-serif");
  write("Chào Lan, mình gửi bạn hoá đơn tháng 12.", 780, 180);
  box("#1a66d6", 950, 585, 140, 54);
  write("Gửi", 1003, 619, "#fff", "bold 20px sans-serif");
  box("#e4e7ec", 1110, 585, 140, 54);
  write("Huỷ", 1163, 619);
  write("×", 1500, 26, "#222", "26px sans-serif");
  canvas.toBlob(done, "image/jpeg", 0.8);
});
const act = (name: string, args: Record<string, unknown>, error?: string): Event => ({
  type: "action",
  id: `demo-${calls++}`,
  name,
  args,
  result: error ? { error } : { ok: true },
});
const ask = (voice = true, text = "git status\nrm -rf ./build\u202e# hsilbup\n", id = `ask-${calls++}`): Event => ({
  type: "confirm_request",
  id,
  name: "type_text",
  args: { text },
  code: "7",
  voice,
});

const LIVE: Event[] = [
  { type: "level", level: "needed" },
  { type: "starting" },
  { type: "status", state: "connected", detail: "" },
  ...say("user", "Chào skyhand, bạn thấy màn hình của mình không?"),
  ...say("model", "Mình thấy rồi. Bạn đang mở trình duyệt và một cửa sổ Terminal."),
];
const ARMED: Event[] = [
  ...LIVE,
  { type: "armed", value: true },
  ...say("user", "Mở trình soạn thảo và gõ xin chào giúp mình."),
  ...say("model", "Được, mình mở trình soạn thảo."),
  act("move", { x: 512, y: 978 }),
  act("click", { x: 512, y: 978 }),
  act("click", { x: 430, y: 402, count: 2 }),
  act("type_text", { text: "Xin chào! Hôm nay mình cùng viết ghi chú nhé." }),
  act("scroll", { x: 500, y: 500, dy: 3 }),
  act("press_keys", { keys: ["ctrl", "alt", "delete"] }, "blocked key combination"),
  ...say("model", "Xong rồi, mình đã gõ lời chào vào ghi chú mới."),
];
const press = (name: string, args: Record<string, unknown>): Event => ({
  type: "confirm_request",
  id: `ask-${calls++}`,
  name,
  args,
  code: "7",
  voice: true,
  picture: mail,
});
const LIMIT = "action limit reached, ask the user";

const SCENES = {
  idle: [{ type: "level", level: "needed" }],
  idlefull: [{ type: "level", level: "full" }],
  live: LIVE,
  armed: ARMED,
  confirm: [...ARMED, ask()],
  button: [...ARMED, ask(false)],
  click: [...ARMED, press("click", { x: 662, y: 709 })],
  corner: [...ARMED, press("click", { x: 990, y: 12, button: "right", count: 2 })],
  drag: [...ARMED, press("drag", { x1: 250, y1: 262, x2: 105, y2: 690 })],
  unseen: [...ARMED, { ...press("click", { x: 662, y: 709 }), picture: null } as Event],
  space: [
    ...ARMED,
    {
      ...press("press_keys", { keys: ["space"] }),
      picture: undefined,
      typed: ["thời tiết"],
      typed_before: ["xin chào"],
      typed_edited: true,
    } as Event,
  ],
  full: [{ type: "level", level: "full" }, ...ARMED.slice(1)],
  notlevel: [...ARMED, { type: "level_problem", problem: "Chưa đổi được mức quyền: skyhand vừa thao tác. Đợi vài giây rồi thử lại." }],
  idleserved: [{ type: "level", level: "needed" }, { type: "served", on: true }],
  watching: [...LIVE, { type: "screen", watching: true, many: false }],
  watchingarmed: [...ARMED, { type: "screen", watching: true, many: false }],
  sharing: [...ARMED, { type: "sharing", on: true }, { type: "ended", detail: "" }],
  repeat: [...ARMED, ask(true, "git status\n", "again"), { type: "confirm_voice", id: "again", state: "repeat" }],
  reconnecting: [...ARMED, { type: "status", state: "reconnecting", detail: "" }],
  long: [...ARMED, ask(true, `echo xong${"\n".repeat(60)}rm -rf ~\n`)],
  limit: [...ARMED, act("click", { x: 88, y: 41 }, LIMIT)],
  ended: [...ARMED, { type: "ended", detail: "Đã ngừng chia sẻ màn hình." }],
  error: [
    ...ARMED,
    { type: "status", state: "error", detail: "ClientError 429 RESOURCE_EXHAUSTED" },
    { type: "ended", detail: "ClientError 429 RESOURCE_EXHAUSTED" },
  ],
  typing: [...LIVE, { type: "mic", on: false }, { type: "speaker", on: false }],
  refused: [...ARMED, { type: "sending", text: "Lưu tệp" }, { type: "text_refused", reason: "busy" }],
  unsaved: [...LIVE, { type: "warning", code: "history" }],
  nomic: [...LIVE, { type: "mic", on: false, problem: "Bạn chưa cho phép dùng micro. Bạn vẫn có thể gõ tin nhắn." }],
  toasts: [
    ...ARMED,
    { type: "warning", warning: "Không gửi được hình màn hình. Hãy kết thúc rồi bắt đầu lại." },
    { type: "warning", code: "history" },
    { type: "mic", on: false, problem: "Không tìm thấy micro. Bạn vẫn có thể gõ tin nhắn." },
    { type: "text_refused", reason: "echo" },
  ],
  buttononly: [...ARMED, { type: "mic", on: false }, ask()],
  warning: [...LIVE, { type: "warning", warning: "Không gửi được hình màn hình. Hãy kết thúc rồi bắt đầu lại." }],
} satisfies Record<string, Event[]>;

/** Stands in for the history API, which a dev build has no server for. */
function fakeHistory(mode: string | null) {
  const hour = (day: number, h: number) => new Date(2026, 11, day, h, 12).getTime() / 1000;
  const titles = [
    "Mở trình soạn thảo và gõ xin chào giúp mình",
    "Tìm công thức nấu phở bò",
    "",
    "Sắp xếp lại các tệp trong thư mục Ảnh du lịch theo ngày chụp giúp mình nhé",
    "Đổi cỡ chữ của cửa sổ Terminal",
  ];
  let sessions = mode === "empty" ? [] : titles.map((title, i) => ({
    id: titles.length - i,
    started_at: hour(23 - i, 20 - i),
    ended_at: null,
    title,
    count: 8 - i,
  }));
  const entries = [
    ["user", { text: "Mở trình soạn thảo và gõ xin chào giúp mình." }],
    ["control", { on: true, by: "switch" }],
    ["action", { name: "click", args: { x: 512, y: 978 }, result: { ok: true } }],
    ["action", { name: "type_text", args: { text: "Xin chào! Hôm nay mình cùng viết ghi chú nhé." }, result: { ok: true } }],
    ["confirm", { name: "press_keys", args: { keys: ["ctrl", "s"] }, allowed: true }],
    ["action", { name: "press_keys", args: { keys: ["ctrl", "s"] }, result: { ok: true } }],
    ["confirm", { name: "press_keys", args: { keys: ["delete"] }, allowed: false }],
    ["model", { text: "Mình đã gõ lời chào và lưu ghi chú." }],
  ].map(([kind, data], i) => ({ at: hour(23, 20) + i, kind, data }));
  let hasKey = false;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const path = String(input);
    if (path === "/api/key") {
      if (init?.method === "PUT") hasKey = true;
      return Response.json({ set: hasKey, locked: false });
    }
    if (!path.startsWith("/api/sessions")) return real(input, init);
    if (mode === "error") return new Response("{}", { status: 503 });
    const id = Number(path.split("/")[3]);
    if (init?.method === "DELETE") {
      sessions = id ? sessions.filter((session) => session.id !== id) : [];
      return Response.json({ ok: true });
    }
    return Response.json(id ? { id, entries } : { sessions });
  };
}

class DemoSession {
  private snapshot: { state: AppState; screen: MediaStream | null } = {
    state: initialState,
    screen: null,
  };
  private readonly listeners = new Set<() => void>();
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(scene: string | null) {
    if (scene === null || scene === "") this.apply({ type: "level", level: "needed" });
    if (scene && Object.hasOwn(SCENES, scene)) {
      this.apply(...SCENES[scene as keyof typeof SCENES]);
    }
    if (this.snapshot.state.phase === "live") this.share();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start = async ({ mic } = { mic: true }) => {
    this.apply({ type: "starting", mic });
    this.share();
    [...ARMED, ask()].slice(1).forEach((event, i) => this.later(900 * (i + 1), event));
  };
  end = () => this.finish({ type: "ended", detail: "" });
  arm = () => this.apply({ type: "armed", value: true });
  stop = (_by?: string) => {
    this.cancel();
    this.apply({ type: "stop_clicked" });
  };
  confirm = (id: string, allow: boolean) => {
    const open = this.snapshot.state.confirm;
    if (open?.id !== id) return;
    if (!allow && open.decision === "countdown") return this.stop();
    if (!allow) return this.apply({ type: "confirm_closed", id, allowed: false });
    this.apply({ type: "allow_clicked", id });
    const { name, args } = open;
    this.later(3600, { type: "action", id, name, args, result: { ok: true } });
  };

  /** A message with "bận" in it is refused. */
  sendText = (draft: string) => {
    const text = messageText(draft);
    if (!text) return false;
    this.apply({ type: "sending", text });
    const answer: Event[] = text.includes("bận")
      ? [{ type: "text_refused", reason: "busy" }]
      : [
          { type: "turn_complete" },
          { type: "transcript", who: "user", text, typed: true },
          { type: "turn_complete" },
        ];
    answer.forEach((event) => this.later(50, event));
    return true;
  };
  setMic = (on: boolean) => this.apply({ type: "mic", on });
  setSpeaker = (on: boolean) => this.apply({ type: "speaker", on });
  setLevel = async (level: Level) => this.apply({ type: "level", level });
  pause = () => this.apply({ type: "armed", value: false });
  resume = () => this.apply({ type: "armed", value: true });
  loadKey = async () => {};
  stopSharing = () => this.apply({ type: "sharing", on: false });

  micLevel = () => Math.max(0, Math.sin(Date.now() / 900)) * wave(130);
  outLevel = () => (Date.now() % 9000 > 6000 ? 0.02 + wave(170) : 0);

  /** A drawn stand-in for the shared screen. */
  private share() {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
    const ctx = canvas.getContext("2d");
    if (!ctx || !canvas.captureStream) return;
    ctx.fillStyle = "#3b6ea8";
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "#f5f5f7";
    ctx.fillRect(110, 60, 420, 220);
    this.snapshot = { ...this.snapshot, screen: canvas.captureStream(1) };
  }

  private finish(event: Event) {
    this.cancel();
    this.snapshot = { ...this.snapshot, screen: null };
    this.apply(event);
  }
  private later(ms: number, event: Event) {
    this.timers.push(setTimeout(() => this.apply(event), ms));
  }
  private cancel() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
  apply(...events: Event[]) {
    this.snapshot = { ...this.snapshot, state: events.reduce(reduce, this.snapshot.state) };
    this.listeners.forEach((listener) => listener());
  }
}

const wave = (period: number) => 0.09 * (1 + Math.sin(Date.now() / period)) * 0.8;

export default function Demo() {
  const [demo] = useState(() => {
    const query = new URLSearchParams(location.search);
    fakeHistory(query.get("history"));
    return new DemoSession(query.get("demo"));
  });
  const { state, screen } = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  useEffect(() => {
    document.documentElement.dataset.ready = "skyhand-demo";
    Object.assign(window, { demo }); // for `demo.apply(event)` from the console
  }, []);
  const { start, end, arm, stop, confirm, sendText, setMic, setSpeaker, micLevel, outLevel } = demo;
  const { setLevel, pause, resume, stopSharing, loadKey } = demo;
  const session: Session = {
    state,
    screen,
    start,
    end,
    arm,
    stop,
    confirm,
    sendText,
    setMic,
    setSpeaker,
    setLevel,
    pause,
    resume,
    stopSharing,
    loadKey,
    micLevel,
    outLevel,
  };
  return <Window session={session} />;
}
