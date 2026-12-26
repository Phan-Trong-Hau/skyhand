/** Which language the user speaks, so that noise is not heard as another; kept by the server, see /api/hearing. */

import { text } from "./language";
import { takeToken } from "./token";

/** "any" leaves it to the model. */
export const HEARING = ["any", "vi", "en"] as const;

export type Hearing = (typeof HEARING)[number];

async function request(
  init: RequestInit,
): Promise<{ status: number; hearing: Hearing | null }> {
  const response = await fetch("/api/hearing", {
    ...init,
    headers: {
      "X-Skyhand-Token": takeToken(),
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });
  const { hearing } = (await response.json()) as { hearing?: unknown };
  return {
    status: response.status,
    hearing: HEARING.find((known) => known === hearing) ?? null,
  };
}

/** Null if the server did not say. */
export async function readHearing(): Promise<Hearing | null> {
  try {
    return (await request({ method: "GET" })).hearing;
  } catch {
    return null;
  }
}

/** What went wrong, or null once it is saved. */
export async function writeHearing(hearing: Hearing): Promise<string | null> {
  try {
    const answer = await request({
      method: "PUT",
      body: JSON.stringify({ hearing }),
    });
    if (answer.hearing === hearing) return null;
    return answer.status === 409
      ? text().hearing.refused
      : text().hearing.failed;
  } catch {
    return text().hearing.failed;
  }
}
