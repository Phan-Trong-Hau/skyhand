/** The saved sessions, over the REST API of src/skyhand/server.py. */

import { text } from "./language";
import type { ToolResult, Who } from "./protocol";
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

export const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Throws an Error whose message is for the user. */
export async function request(
  path: string,
  { method = "GET", missing = text().past.gone }: { method?: "GET" | "DELETE"; missing?: string } = {},
): Promise<Fields> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { "X-Skyhand-Token": takeToken() },
      cache: "no-store",
    });
  } catch {
    throw new Error(text().past.unreachable);
  }
  if (response.status === 404) {
    if (method === "DELETE") return {}; // already gone
    throw new Error(missing);
  }
  if (response.status === 401) {
    throw new Error(text().session.noToken);
  }
  if (response.status === 409) {
    throw new Error(text().past.refused);
  }
  if (!response.ok) throw new Error(text().past.unreadable);
  const body: unknown = await response.json().catch(() => null);
  if (!isObject(body)) throw new Error(text().past.unreadable);
  return body;
}

export async function listSessions(): Promise<Summary[]> {
  const { sessions } = await request("/api/sessions");
  if (!Array.isArray(sessions)) throw new Error(text().past.unreadable);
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
  const { entries } = await request(`/api/sessions/${id}`);
  if (!Array.isArray(entries)) throw new Error(text().past.unreadable);
  return entries.flatMap(parseEntry);
}

/** One session, or all of them. */
export async function deleteSessions(id: number | null): Promise<void> {
  await request(`/api/sessions${id === null ? "" : `/${id}`}`, { method: "DELETE" });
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
  if (result.ok !== true) return null;
  return typeof result.window === "string" ? { ok: true, window: result.window } : { ok: true };
}
