/** After how long a forgotten session ends; kept by the server, see /api/idle in src/skyhand/server.py. */

import { text } from "./language";
import { takeToken } from "./token";

/** The minutes that the server takes; 0 is never. */
export const IDLE_MINUTES = [2, 5, 10, 30, 0];

async function request(init: RequestInit): Promise<{ status: number; minutes: number | null }> {
  const response = await fetch("/api/idle", {
    ...init,
    headers: { "X-Skyhand-Token": takeToken(), "Content-Type": "application/json" },
    cache: "no-store",
  });
  const { minutes } = (await response.json()) as { minutes?: unknown };
  return { status: response.status, minutes: typeof minutes === "number" ? minutes : null };
}

/** Null if the server did not say. */
export async function readIdle(): Promise<number | null> {
  try {
    return (await request({ method: "GET" })).minutes;
  } catch {
    return null;
  }
}

/** What went wrong, or null once it is saved. */
export async function writeIdle(minutes: number): Promise<string | null> {
  try {
    const answer = await request({ method: "PUT", body: JSON.stringify({ minutes }) });
    if (answer.minutes === minutes) return null;
    return answer.status === 409 ? text().idle.refused : text().idle.failed;
  } catch {
    return text().idle.failed;
  }
}
