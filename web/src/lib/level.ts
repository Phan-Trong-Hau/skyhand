/** The permission level, kept by the server; see /api/level in src/skyhand/server.py. */

import { takeToken } from "./token";

/** From the least to the most that runs without asking. */
export const LEVELS = [
  {
    id: "ask",
    name: "Hỏi tất cả",
    text: "Hỏi trước mỗi cú bấm chuột, kéo thả và các phím có tác dụng như vậy.",
  },
  {
    id: "needed",
    name: "Cần thiết",
    text: "Tự bấm chuột và gõ chữ. Vẫn hỏi trước Enter, Delete, phần lớn phím tắt và đoạn chữ nhiều dòng.",
  },
  {
    id: "full",
    name: "Toàn quyền",
    text: "Không hỏi gì cả. Điều khiển tự bật khi bắt đầu phiên.",
  },
] as const;

export type Level = (typeof LEVELS)[number]["id"];

export const levelOf = (id: Level) => LEVELS.find((level) => level.id === id)!;
export const isLevel = (value: unknown): value is Level => LEVELS.some(({ id }) => id === value);
export const raises = (from: Level, to: Level): boolean =>
  LEVELS.indexOf(levelOf(to)) > LEVELS.indexOf(levelOf(from));

const REFUSED = "Chưa đổi được mức quyền: skyhand vừa thao tác. Đợi vài giây rồi thử lại.";
const FAILED = "Chưa đổi được mức quyền: không kết nối được với skyhand.";
const UNSAVED = "Đã đổi mức quyền, nhưng không lưu được: lần mở sau có thể là mức khác.";

async function request(init: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch("/api/level", {
    ...init,
    headers: { "X-Skyhand-Token": takeToken(), "Content-Type": "application/json" },
    cache: "no-store",
  });
  return { status: response.status, body: await response.json() };
}

/** The level that holds, and how often the user has pressed STOP. Null if the server did not say. */
export async function readLevel(): Promise<{ level: Level; stops: number } | null> {
  try {
    const { body } = await request({ method: "GET" });
    const { level, stops } = body;
    return isLevel(level) && typeof stops === "number" ? { level, stops } : null;
  } catch {
    return null;
  }
}

/** Ask for a level. Without one in the answer, the old one still holds. */
export async function writeLevel(level: Level): Promise<{ level?: Level; problem?: string }> {
  try {
    const { status, body } = await request({ method: "PUT", body: JSON.stringify({ level }) });
    if (status === 409) return { problem: REFUSED };
    if (!isLevel(body.level)) return { problem: FAILED };
    return { level: body.level, problem: body.saved === true ? undefined : UNSAVED };
  } catch {
    return { problem: FAILED };
  }
}
