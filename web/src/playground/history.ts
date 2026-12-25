/** Stands in for the history API, which demos have no server for. */
export function fakeHistory(mode: string | null) {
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
