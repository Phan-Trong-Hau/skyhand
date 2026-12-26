import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { configDir, knownKeys, readLanguage, sidecarEnv } from "../src/settings";

const KEY = "AIzaFake-key_for.tests0123456789";
let dir: string;
const file = () => join(dir, ".env");

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), "skyhand-")), "skyhand");
});

test("the directory follows XDG_CONFIG_HOME unless it is relative", () => {
  expect(configDir({ XDG_CONFIG_HOME: "/x" })).toBe("/x/skyhand");
  expect(configDir({ XDG_CONFIG_HOME: "x" })).toBe(join(homedir(), ".config/skyhand"));
  expect(configDir({})).toBe(join(homedir(), ".config/skyhand"));
});

test("knows the keys that must stay out of the log", () => {
  expect(knownKeys(dir, {})).toEqual([]);
  mkdirSync(dir);
  writeFileSync(file(), `# GEMINI_API_KEY=no\nGEMINI_API_KEY='${KEY}'\n`);
  expect(knownKeys(dir, { GEMINI_API_KEY: " env " })).toEqual([KEY, "env"]);
});

test("a file that cannot be read is left to the server", () => {
  mkdirSync(file(), { recursive: true });
  expect(knownKeys(dir, {})).toEqual([]);
});

test("the server prints its URL, even if the app runs in the service's environment", () => {
  expect(sidecarEnv({ GEMINI_API_KEY: "env", SKYHAND_SERVICE: "1" })).toEqual({ GEMINI_API_KEY: "env" });
});

test("the language is English unless the file says otherwise", () => {
  const dir = mkdtempSync(join(tmpdir(), "skyhand-"));
  expect(readLanguage(dir)).toBe("en");
  for (const [saved, language] of [["vi\n", "vi"], ["en\n", "en"], ["", "en"], ["fr", "en"], ["VI", "en"], ["vi en", "en"]] as const) {
    writeFileSync(join(dir, "language"), saved);
    expect(readLanguage(dir)).toBe(language);
  }
});
