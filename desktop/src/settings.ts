/** Where the server keeps its settings, among them the API key, which the page asks for. */

import { type FSWatcher, readFileSync, watch } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { type Language, LANGUAGES } from "./text";

type Env = Record<string, string | undefined>;

const NAME = "GEMINI_API_KEY";

/** $XDG_CONFIG_HOME/skyhand; a relative XDG_CONFIG_HOME is ignored. */
export function configDir(env: Env): string {
  const config = env.XDG_CONFIG_HOME ?? "";
  return join(isAbsolute(config) ? config : join(homedir(), ".config"), "skyhand");
}

/** What the user chose in the page, which the server keeps here. Anything else means English. */
export function readLanguage(dir: string): Language {
  try {
    const saved = readFileSync(join(dir, "language"), "utf8").trim();
    return LANGUAGES.find((language) => language === saved) ?? "en";
  } catch {
    return "en";
  }
}

/** Without a watch, as when the system has no more of them, the next start will do. */
export function onLanguageChange(dir: string, changed: () => void): FSWatcher | null {
  try {
    return watch(dir, { persistent: false }, (_event, name) => {
      if (name === "language") changed();
    }).on("error", () => {});
  } catch {
    return null;
  }
}

function readLines(dir: string): string[] {
  try {
    return readFileSync(join(dir, ".env"), "utf8").split(/\r?\n/);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

const isKeyLine = (line: string) => line.split("=", 1)[0]!.trim() === NAME && line.includes("=");

function savedKey(dir: string): string {
  const line = readLines(dir).findLast(isKeyLine);
  const value = line?.slice(line.indexOf("=") + 1).trim() ?? "";
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1).trim() : value;
}

/** Keys the server may use, to keep out of its log. It reads and writes the file itself. */
export function knownKeys(dir: string, env: Env): string[] {
  let saved = "";
  try {
    saved = savedKey(dir);
  } catch {
    // the server reports what it cannot read
  }
  return [saved, (env[NAME] ?? "").trim()].filter(Boolean);
}

export function sidecarEnv(env: Env): Env {
  const result = { ...env };
  delete result.SKYHAND_SERVICE; // it would write the URL to a file instead of printing it
  return result;
}
