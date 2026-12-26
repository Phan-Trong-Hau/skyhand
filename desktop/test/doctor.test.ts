import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { doctor, type Machine } from "../src/doctor";

const KEY = "AIzaFakeKeyForTests0123456789";
let machine: Machine;
let server: Server | null = null;

/** A port that answers every request with the status, or that nobody listens on. */
async function listen(status: number | null): Promise<number> {
  const probe = createServer((_request, response) => response.writeHead(status ?? 500).end());
  await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
  const { port } = probe.address() as AddressInfo;
  if (status === null) await new Promise((done) => probe.close(done));
  else server = probe;
  return port;
}

beforeEach(async () => {
  const root = mkdtempSync(join(tmpdir(), "skyhand-"));
  for (const dir of ["dev", "bin", "config"]) mkdirSync(join(root, dir));
  writeFileSync(join(root, "dev/uinput"), "");
  writeFileSync(join(root, "bin/wl-copy"), "");
  chmodSync(join(root, "bin/wl-copy"), 0o755);
  writeFileSync(join(root, "config/.env"), `GEMINI_API_KEY=${KEY}\n`);
  machine = {
    env: { PATH: join(root, "bin"), XDG_SESSION_TYPE: "wayland", WAYLAND_DISPLAY: "wayland-1" },
    config: join(root, "config"),
    language: "en",
    sandboxed: true,
    root,
    port: await listen(null),
  };
});
afterEach(() => {
  server?.close();
  server = null;
});

test("a ready computer passes, and the key is not shown", async () => {
  const { lines, ok } = await doctor(machine);
  expect(ok).toBe(true);
  expect(lines).toEqual(["sandbox", "wayland", "wl-copy", "uinput", "api-key", "port"].map((name) => `ok    ${name}`));
});

test.each<[string, string, (machine: Machine) => Partial<Machine>]>([
  ["sandbox", ".deb", () => ({ sandboxed: false })],
  ["wayland", "Wayland", ({ env }) => ({ env: { ...env, XDG_SESSION_TYPE: "x11" } })],
  ["wl-copy", "sudo apt install wl-clipboard", ({ env }) => ({ env: { ...env, PATH: "/nowhere" } })],
  ["uinput", "udevadm control --reload", () => ({ root: "/nowhere" })],
  ["api-key", "Settings", () => ({ config: "/nowhere" })],
])("a failing %s says what to do", async (name, hint, change) => {
  const { lines, ok } = await doctor({ ...machine, ...change(machine) });
  const failed = lines.filter((line) => line.startsWith("FAIL"));
  expect(ok).toBe(false);
  expect(failed).toEqual([expect.stringMatching(`^FAIL  ${name}: `)]);
  expect(failed[0]).toContain(hint);
});

test("a skyhand that runs is not a problem, another program on its port is", async () => {
  const running = await doctor({ ...machine, port: await listen(200) });
  expect(running.ok).toBe(true);
  expect(running.lines.at(-1)).toBe("ok    port (Skyhand is running)");
  server!.close();
  const taken = await doctor({ ...machine, port: await listen(404) });
  expect(taken.lines.at(-1)).toMatch(/^FAIL {2}port: Port \d+ is in use/);
});

test("it speaks the chosen language", async () => {
  const { lines } = await doctor({ ...machine, language: "vi", config: "/nowhere" });
  expect(lines.join()).toContain("Cài đặt");
});
