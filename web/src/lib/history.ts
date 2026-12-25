/** The saved sessions, over the REST API of src/skyhand/server.py. */

import type { ToolResult, Who } from "./protocol";
import { NO_TOKEN } from "./session";
import { takeToken } from "./token";

export interface Summary {
  id: number;
  /** Milliseconds, as every time here. */
  startedAt: number;
  /** The first thing the user said or typed; empty if nothing. */
  title: string;
  count: number;
}

export type Entry = { at: number } & (
  | { kind: Who; text: string }
  | { kind: "action"; name: string; args: Record<string, unknown>; result: ToolResult }
  | { kind: "confirm"; name: string; args: Record<string, unknown>; allowed: boolean }
  /** What turned control on or off; `acting` if skyhand was or had just been at work. */
  | { kind: "control"; on: boolean; by: string; acting: boolean }
);

type Fields = Record<string, any>; // what the file holds is checked before use

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const UNREADABLE = "Không đọc được lịch sử trên máy.";

/** Throws an Error whose message is for the user. */
async function request(path: string, method: "GET" | "DELETE" = "GET"): Promise<Fields> {
  let response: Response;
  try {
    response = await fetch(`/api/sessions${path}`, {
      method,
      headers: { "X-Skyhand-Token": takeToken() },
      cache: "no-store",
    });
  } catch {
    throw new Error("Không kết nối được với skyhand.");
  }
  if (response.status === 404) {
    if (method === "DELETE") return {}; // already gone
    throw new Error("Phiên này không còn nữa.");
  }
  if (response.status === 401) {
    throw new Error(NO_TOKEN);
  }
  if (response.status === 409) {
    throw new Error("skyhand đang được phép điều khiển. Tắt điều khiển rồi thử lại.");
  }
  if (!response.ok) throw new Error(UNREADABLE);
  return response.json().catch(() => {
    throw new Error(UNREADABLE);
  });
}

export async function listSessions(): Promise<Summary[]> {
  const { sessions } = await request("");
  if (!Array.isArray(sessions)) throw new Error(UNREADABLE);
  return sessions.flatMap(parseSummary).sort((a, b) => b.startedAt - a.startedAt);
}

/** Nothing for a session that cannot be opened or placed in time. */
function parseSummary(session: unknown): Summary[] {
  if (!isObject(session)) return [];
  const { id, started_at, title, count } = session;
  if (typeof id !== "number" || typeof started_at !== "number") return [];
  return [
    {
      id,
      startedAt: started_at * 1000,
      title: typeof title === "string" ? title : "",
      count: typeof count === "number" ? count : 0,
    },
  ];
}

export async function readSession(id: number): Promise<Entry[]> {
  const { entries } = await request(`/${id}`);
  if (!Array.isArray(entries)) throw new Error(UNREADABLE);
  return entries.flatMap(parseEntry);
}

/** One session, or all of them. */
export async function deleteSessions(id: number | null): Promise<void> {
  await request(id === null ? "" : `/${id}`, "DELETE");
}

/** Nothing for an entry this page does not understand. */
function parseEntry(entry: unknown): Entry[] {
  if (!isObject(entry) || !isObject(entry.data)) return [];
  const { kind, data } = entry;
  const at = typeof entry.at === "number" ? entry.at * 1000 : 0;
  if (kind === "user" || kind === "model") {
    return typeof data.text === "string" ? [{ at, kind, text: data.text }] : [];
  }
  if (kind === "control") {
    const { on, by, acting } = data;
    if (typeof on !== "boolean" || typeof by !== "string") return [];
    return [{ at, kind, on, by, acting: acting === true }];
  }
  const { name, args, result, allowed } = data;
  if (typeof name !== "string" || !isObject(args)) return [];
  if (kind === "action") {
    const outcome = parseResult(result);
    return outcome ? [{ at, kind, name, args, result: outcome }] : [];
  }
  if (kind === "confirm" && typeof allowed === "boolean") {
    return [{ at, kind, name, args, allowed }];
  }
  return [];
}

function parseResult(result: unknown): ToolResult | null {
  if (!isObject(result)) return null;
  if ("error" in result) {
    return typeof result.error === "string" ? { error: result.error } : null;
  }
  return result.ok === true ? { ok: true } : null;
}
