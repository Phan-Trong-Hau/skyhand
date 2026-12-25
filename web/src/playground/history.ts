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
