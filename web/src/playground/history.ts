import { DEMO_TEXTS } from "../demo-text";
import { language } from "../lib/language";

/** Stands in for the history API, which a dev build has no server for. */
export function fakeHistory(mode: string | null) {
  const hour = (day: number, h: number) => new Date(2026, 11, day, h, 12).getTime() / 1000;
  const own = DEMO_TEXTS[language()];
  const { titles } = own;
  let sessions = mode === "empty" ? [] : titles.map((title, i) => ({
    id: titles.length - i,
    started_at: hour(23 - i, 20 - i),
    ended_at: null,
    title,
    count: 8 - i,
  }));
  const entries = [
    ["user", { text: own.task }],
    ["control", { on: true, by: "switch" }],
    ["action", { name: "click", args: { x: 512, y: 978 }, result: { ok: true } }],
    ["action", { name: "type_text", args: { text: own.note }, result: { ok: true } }],
    ["confirm", { name: "press_keys", args: { keys: ["ctrl", "s"] }, allowed: true }],
    ["action", { name: "press_keys", args: { keys: ["ctrl", "s"] }, result: { ok: true } }],
    ["confirm", { name: "press_keys", args: { keys: ["delete"] }, allowed: false }],
    ["model", { text: own.saved }],
  ].map(([kind, data], i) => ({ at: hour(23, 20) + i, kind, data }));
  const trace = mode === "empty" ? [] : fakeTrace(own, hour(23, 20));
  let hasKey = false;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const path = String(input);
    if (path === "/api/language") {
      return init?.method === "POST"
        ? new Response(init.body as string)
        : Response.json({ language: language() });
    }
    if (path === "/api/idle") {
      return init?.method === "PUT" ? new Response(init.body as string) : Response.json({ minutes: 5 });
    }
    if (path === "/api/key") {
      if (init?.method === "PUT") hasKey = true;
      return Response.json({ set: hasKey, locked: false });
    }
    const stats = path.startsWith("/api/stats");
    if (!stats && !path.startsWith("/api/sessions")) return real(input, init);
    if (mode === "error") return new Response("{}", { status: 503 });
    if (stats) return Response.json(fakeStats(mode));
    if (path.endsWith("/trace")) return Response.json({ id: Number(path.split("/")[3]), trace });
    const id = Number(path.split("/")[3]);
    if (init?.method === "DELETE") {
      sessions = id ? sessions.filter((session) => session.id !== id) : [];
      return Response.json({ ok: true });
    }
    return Response.json(id ? { id, entries } : { sessions });
  };
}

type Texts = (typeof DEMO_TEXTS)["en"];

/** One session as the server would have recorded it; the times fit the entries above. */
function fakeTrace(own: Texts, start: number) {
  const call = (name: string, args: object, more: object = {}) => ({
    name, args, turn: 1, risky: false, approval: null, wait_ms: 4, approval_ms: null, act_ms: 310, look_ms: 420,
    total_ms: 760, result: { ok: true }, picture_bytes: 148_000, withdrawn: false,
    told: { sent: true, verified: false, note: own.look, screen_changed: true, untrusted_title: own.window }, ...more,
  });
  const asked = { risky: true, approval_ms: 900, total_ms: 1640 };
  return [
    [-1, "connect", {
      provider: "gemini", model: "gemini-4-live", app: "0.1.0", level: "needed", language: language(), resumed: false,
      instruction: own.instruction, tools: ["move", "click", "drag", "scroll", "type_text", "press_keys", "open_app"],
    }],
    [-0.6, "connected", { ms: 412 }],
    [1.2, "note", { text: `[skyhand] ${own.controlNote}` }],
    [2.3, "call", call("click", { x: 512, y: 978 })],
    [3.3, "call", call("type_text", { text: own.note })],
    [5.3, "call", call("press_keys", { keys: ["ctrl", "s"] }, { ...asked, approval: "voice" })],
    [6.3, "call", call("press_keys", { keys: ["delete"] }, {
      ...asked, approval: "refused", act_ms: null, look_ms: null, picture_bytes: 0,
      result: { error: "user did not approve" }, told: { error: "user did not approve" },
    })],
    [7.5, "turn", {
      n: 1, first_ms: 840, audio_in_ms: 3100, audio_out_ms: 2400, frames: 8, frame_bytes: 1_180_000, end: "complete",
    }],
    [7.6, "usage", {
      turn: 1, prompt: 5210, prompt_by: { text: 1450, audio: 620, image: 3140 }, response: 188, response_by: { audio: 188 },
      total: 5398,
    }],
  ].map(([after, kind, data]) => ({ at: start + (after as number), kind, data }));
}

/** `measured` adds what the app cannot tell yet: tokens and cost. */
function fakeStats(mode: string | null) {
  const empty = mode === "empty";
  const ms = (p50: number, p95: number) => (empty ? { p50: null, p95: null } : { p50, p95 });
  const today = new Date();
  const calls = empty ? [] : [14, 0, 0, 22, 9, 31, 0, 6, 18, 0, 0, 27, 12, 40, 16, 0, 5, 24, 0, 0, 33, 19, 8, 26];
  const by_day = calls.flatMap((count, ago) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago, 12);
    const name = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, "0"));
    return count ? [{ day: name.join("-"), sessions: 1 + (count % 3), calls: count, errors: count % 5 }] : [];
  });
  const sum = (key: "sessions" | "calls" | "errors") => by_day.reduce((all, day) => all + day[key], 0);
  const tool = (name: string, count: number, errors: number, unchanged: number, p50: number, p95: number) => ({
    name, count, errors, unchanged, ms: ms(p50, p95),
  });
  const known = [
    tool("type_text", 74, 6, 2, 680, 1240), tool("press_keys", 52, 5, 4, 540, 1100),
    tool("scroll", 23, 1, 3, 590, 930), tool("open_app", 11, 2, 0, 1450, 3020),
  ];
  const rest = (key: "count" | "errors") => known.reduce((all, one) => all + one[key], 0);
  const tools = [tool("click", sum("calls") - rest("count"), sum("errors") - rest("errors"), 9, 790, 1620), ...known];
  return {
    days: 30,
    sessions: sum("sessions"),
    connections: empty ? { tried: 0, lost: 0, fatal: 0 } : { tried: 38, lost: 5, fatal: 1 },
    turns: { count: empty ? 0 : 214, interrupted: empty ? 0 : 17, first_ms: ms(870, 2140) },
    calls: empty ? [] : tools,
    approvals: { asked: empty ? 0 : 46, allowed: empty ? 0 : 41, ms: ms(3900, 9200) },
    tokens: mode === "measured" ? { prompt: 1_284_000, response: 41_300 } : null,
    cost_usd: mode === "measured" ? 1.87 : null,
    by_day: by_day.reverse(),
  };
}
