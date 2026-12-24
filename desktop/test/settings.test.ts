import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { configDir, readKey, saveKey, sidecarEnv } from "../src/settings";

const KEY = "AIzaFake-key_for.tests0123456789";
let dir: string;
const file = () => join(dir, ".env");
const mode = (path: string) => statSync(path).mode & 0o777;

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), "skyhand-")), "skyhand");
});

test("the directory follows XDG_CONFIG_HOME unless it is relative", () => {
  expect(configDir({ XDG_CONFIG_HOME: "/x" })).toBe("/x/skyhand");
  expect(configDir({ XDG_CONFIG_HOME: "x" })).toBe(join(homedir(), ".config/skyhand"));
  expect(configDir({})).toBe(join(homedir(), ".config/skyhand"));
});

test("a saved key is private and can be read back", () => {
  saveKey(dir, KEY);
  expect(readKey(dir, {})).toBe(KEY);
  expect(mode(file())).toBe(0o600);
  expect(mode(dir)).toBe(0o700);
  expect(readdirSync(dir)).toEqual([".env"]);
});

test("loose permissions are tightened, and other settings kept", () => {
  mkdirSync(dir, { mode: 0o755 });
  writeFileSync(file(), "GEMINI_MODEL=m\nGEMINI_API_KEY=old\n GEMINI_API_KEY = older\n");
  chmodSync(file(), 0o644);
  saveKey(dir, KEY);
  expect(readFileSync(file(), "utf8")).toBe(`GEMINI_MODEL=m\nGEMINI_API_KEY=${KEY}\n`);
  expect(mode(file())).toBe(0o600);
  expect(mode(dir)).toBe(0o700);
});

test.each([`${KEY}\nGEMINI_MODEL=x`, `${KEY}\r`, `${KEY}\n`, "", "   ", `"${KEY}"`, "a b", "short", "é".repeat(30)])(
  "refuses %j and writes nothing",
  (key) => {
    expect(() => saveKey(dir, key)).toThrow(/Khoá API/);
    expect(readKey(dir, {})).toBe("");
  },
);

test("the refusal does not repeat the key", () => {
  expect(() => saveKey(dir, `${KEY}\nx`)).toThrow(expect.not.objectContaining({ message: expect.stringContaining(KEY) }));
});

test("reads the file as the server does", () => {
  mkdirSync(dir);
  writeFileSync(file(), `# GEMINI_API_KEY=no\nGEMINI_API_KEY='${KEY}'\n`);
  expect(readKey(dir, { GEMINI_API_KEY: "env" })).toBe(KEY);
});

test("the environment's key is used only without one in the file", () => {
  expect(readKey(dir, { GEMINI_API_KEY: " env " })).toBe("env");
  expect(sidecarEnv(dir, { GEMINI_API_KEY: "env", A: "1" })).toEqual({ GEMINI_API_KEY: "env", A: "1" });
  saveKey(dir, KEY);
  // The server prefers its environment, so an old key there would win.
  expect(sidecarEnv(dir, { GEMINI_API_KEY: "env", A: "1", SKYHAND_SERVICE: "1" })).toEqual({ A: "1" });
});
