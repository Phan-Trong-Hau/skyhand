/** The API key, kept in the .env that the server reads from its working directory. */

import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

type Env = Record<string, string | undefined>;

const NAME = "GEMINI_API_KEY";
const VALID = /^[\w.~+/=-]{20,512}$/; // no quotes, spaces or new lines, so no other setting

/** $XDG_CONFIG_HOME/skyhand; a relative XDG_CONFIG_HOME is ignored. */
export function configDir(env: Env): string {
  const config = env.XDG_CONFIG_HOME ?? "";
  return join(isAbsolute(config) ? config : join(homedir(), ".config"), "skyhand");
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

/** The key the server will use, or "" if there is none. */
export function readKey(dir: string, env: Env): string {
  return savedKey(dir) || (env[NAME] ?? "").trim();
}

/** The server's environment. It prefers a key there over the file's, so one is left only as a fallback. */
export function sidecarEnv(dir: string, env: Env): Env {
  const result = { ...env };
  delete result.SKYHAND_SERVICE; // it would write the URL to a file instead of printing it
  if (savedKey(dir)) delete result[NAME];
  return result;
}

/** Save the key where only this user can read it. The error never repeats it. */
export function saveKey(dir: string, key: string): void {
  if (!VALID.test(key)) {
    throw new Error("Khoá API không hợp lệ. Hãy dán đúng khoá, không có khoảng trắng hay xuống dòng.");
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const kept = readLines(dir).filter((line) => line.trim() && !isKeyLine(line));
  // A new file renamed over the old one: never half written, never with looser permissions.
  const draft = join(dir, `.env.${process.pid}`);
  rmSync(draft, { force: true });
  writeFileSync(draft, [...kept, `${NAME}=${key}`, ""].join("\n"), { mode: 0o600, flag: "wx" });
  renameSync(draft, join(dir, ".env"));
}
