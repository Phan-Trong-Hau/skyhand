/** The language of the interface, kept by the server; see /api/language in src/skyhand/server.py. */

import { useSyncExternalStore } from "react";
import { en, type Text } from "./text/en";
import { vi } from "./text/vi";
import { takeToken } from "./token";

/** Each with its own name for itself, so that anyone can find theirs. */
export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "vi", name: "Tiếng Việt" },
] as const;

export type Language = (typeof LANGUAGES)[number]["id"];

const TEXTS: Record<Language, Text> = { en, vi };

const isLanguage = (value: unknown): value is Language => LANGUAGES.some(({ id }) => id === value);

let current: Language = "en";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const language = (): Language => current;

/** The words of the language right now; a component uses `useText`, to follow a change. */
export const text = (): Text => TEXTS[current];

export const useLanguage = (): Language => useSyncExternalStore(subscribe, language);
export const useText = (): Text => useSyncExternalStore(subscribe, text);

/** Only for the page; `changeLanguage` tells the server too. */
export function setLanguage(next: Language): void {
  current = next;
  listeners.forEach((listener) => listener());
}

async function request(init: RequestInit): Promise<{ status: number; body: unknown }> {
  const response = await fetch("/api/language", {
    ...init,
    headers: { "X-Skyhand-Token": takeToken(), "Content-Type": "application/json" },
    cache: "no-store",
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

const named = (body: unknown): Language | null => {
  const value = (body as { language?: unknown } | null)?.language;
  return isLanguage(value) ? value : null;
};

/** Follow the server. An older one has no such endpoint, and then it stays English. */
export async function loadLanguage(): Promise<void> {
  try {
    const { status, body } = await request({ method: "GET" });
    const found = status === 200 ? named(body) : status === 404 ? "en" : null;
    if (found && found !== current) setLanguage(found);
  } catch {
    // no answer: whatever needs the server says so
  }
}

/** What went wrong, or null once it has changed. */
export async function changeLanguage(wanted: Language): Promise<string | null> {
  try {
    const { status, body } = await request({
      method: "POST",
      body: JSON.stringify({ language: wanted }),
    });
    if (status === 409) return text().language.refused;
    if (status !== 200) return text().language.failed;
    setLanguage(named(body) ?? wanted);
    return null;
  } catch {
    return text().language.failed;
  }
}
