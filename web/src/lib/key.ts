/** The Gemini API key, kept by the server; see /api/key in src/skyhand/server.py. */

import { text } from "./language";
import { takeToken } from "./token";

export interface KeyState {
  /** Whether there is a key. The server never says which. */
  set: boolean;
  /** There is a session, or was a moment ago: what is typed may be the model's. */
  locked: boolean;
}

async function request(init: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch("/api/key", {
    ...init,
    headers: { "X-Skyhand-Token": takeToken(), "Content-Type": "application/json" },
    cache: "no-store",
  });
  return { status: response.status, body: await response.json() };
}

/** Null if the server did not say. */
export async function readKeyState(): Promise<KeyState | null> {
  try {
    const { set, locked } = (await request({ method: "GET" })).body;
    return typeof set === "boolean" && typeof locked === "boolean" ? { set, locked } : null;
  } catch {
    return null;
  }
}

/** What went wrong, or null once it is saved. */
export async function writeKey(key: string): Promise<string | null> {
  try {
    const { status, body } = await request({ method: "PUT", body: JSON.stringify({ key }) });
    if (body.set === true) return null;
    const { invalid, refused, unsaved, failed } = text().key;
    return new Map([[400, invalid], [409, refused], [503, unsaved]]).get(status) ?? failed;
  } catch {
    return text().key.failed;
  }
}
