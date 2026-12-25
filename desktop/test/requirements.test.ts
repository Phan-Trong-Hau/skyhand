import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test } from "vitest";
import { missingSetup } from "../src/requirements";

const RULE = readFileSync(join(import.meta.dirname, "../../packaging/60-skyhand-uinput.rules"), "utf8").trim();
let root: string;
let env: Record<string, string>;

const add = (path: string, mode = 0o755) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), "");
  chmodSync(join(root, path), mode);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "skyhand-"));
  env = { PATH: `/nowhere:${root}/bin` };
});

test("nothing is missing", () => {
  add("dev/uinput");
  add("bin/wl-copy");
  expect(missingSetup(env, "en", root)).toBeNull();
});

test("without the udev rule it gives the packaged one", () => {
  add("bin/wl-copy");
  const text = missingSetup(env, "en", root)!;
  expect(text).toContain(RULE);
  expect(text).toContain("udevadm control --reload");
  expect(text).toContain("every program"); // what the rule opens
  expect(text).not.toContain("wl-clipboard");
});

test.each(["etc", "usr/lib"])("with a rule in %s that is not in effect it says to restart", (dir) => {
  add(`${dir}/udev/rules.d/60-skyhand-uinput.rules`);
  add("dev/uinput", 0o444);
  add("bin/wl-copy");
  const text = missingSetup(env, "en", root)!;
  expect(text).toContain("restart the computer");
  expect(text).not.toContain("sudo");
});

test("without wl-copy it names the package", () => {
  add("dev/uinput");
  add("bin/wl-copy", 0o644); // not a program
  expect(missingSetup(env, "en", root)).toContain("sudo apt install wl-clipboard");
  expect(missingSetup({}, "en", root)).toContain("sudo apt install wl-clipboard");
});

test("in Vietnamese it gives the same commands", () => {
  const commands = (text: string) => text.split("\n").filter((line) => /^(sudo|echo) /.test(line));
  const [english, vietnamese] = (["en", "vi"] as const).map((language) => missingSetup(env, language, root)!);
  expect(commands(vietnamese!)).toEqual(commands(english!));
  expect(commands(english!)).toHaveLength(3);
  expect(vietnamese).toContain("mọi chương trình");
});
