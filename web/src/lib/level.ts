/** The permission level, kept by the server; see /api/level in src/skyhand/server.py. */

import { text } from "./language";
import { takeToken } from "./token";

/** From the least to the most that runs without asking. */
export const LEVELS = ["ask", "needed", "full"] as const;

export type Level = (typeof LEVELS)[number];

export const isLevel = (value: unknown): value is Level => LEVELS.some((level) => level === value);
export const raises = (from: Level, to: Level): boolean =>
  LEVELS.indexOf(to) > LEVELS.indexOf(from);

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
    if (status === 409) return { problem: text().levels.refused };
    if (!isLevel(body.level)) return { problem: text().levels.failed };
    return { level: body.level, problem: body.saved === true ? undefined : text().levels.unsaved };
  } catch {
    return { problem: text().levels.failed };
  }
}
