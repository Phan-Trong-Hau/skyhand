/** The Gemini API key, kept by the server; see /api/key in src/skyhand/server.py. */

import { takeToken } from "./token";

export interface KeyState {
  /** Whether there is a key. The server never says which. */
  set: boolean;
  /** There is a session, or was a moment ago: what is typed may be the model's. */
  locked: boolean;
}

const INVALID = "Khoá API không hợp lệ. Hãy dán đúng khoá, không có khoảng trắng hay xuống dòng.";
const LOCKED = "Chưa lưu: đang có phiên, hoặc phiên vừa kết thúc. Đợi vài giây rồi dán lại.";
const UNSAVED = "Chưa lưu được khoá: không ghi được file trong ~/.config/skyhand.";
const FAILED = "Chưa lưu được khoá: không kết nối được với skyhand.";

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
    return new Map([[400, INVALID], [409, LOCKED], [503, UNSAVED]]).get(status) ?? FAILED;
  } catch {
    return FAILED;
  }
}
