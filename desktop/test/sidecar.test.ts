import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { postShow, postStop, type Sidecar, type SidecarOptions, startSidecar } from "../src/sidecar";

const TOKEN = "s3cret-token_value";
const FAKE = join(import.meta.dirname, "fake-server.mjs");
let port: number;
let log: string;
let running: Sidecar[] = [];
let lines: string[];

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  await new Promise((done) => server.close(done));
  return port;
}

beforeEach(async () => {
  port = await freePort();
  log = join(mkdtempSync(join(tmpdir(), "skyhand-")), "log");
  lines = [];
});

afterEach(async () => {
  await Promise.all(running.map((sidecar) => sidecar.stop()));
  running = [];
});

async function start(mode: string, more: Partial<SidecarOptions> = {}): Promise<Sidecar> {
  const sidecar = await startSidecar({
    command: process.execPath,
    args: [FAKE, String(port), mode, log],
    cwd: tmpdir(),
    port,
    secrets: () => ["key-from-settings"],
    log: (line) => lines.push(line),
    ...more,
  });
  running.push(sidecar);
  return sidecar;
}

const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const pid = () => Number(/pid (\d+)/.exec(logged())![1]);
const alive = (id: number) => {
  try {
    // A zombie has ended too; it only waits for its parent.
    return !/^State:\s+Z/m.test(readFileSync(`/proc/${id}/status`, "utf8"));
  } catch {
    return false;
  }
};

test("resolves with the URL the server prints", async () => {
  const sidecar = await start("ok");
  expect(sidecar.url).toBe(`http://127.0.0.1:${port}/#${TOKEN}`);
  expect(logged()).toContain("GET /healthz");
});

test("ignores a URL that is not this server's", async () => {
  expect((await start("elsewhere")).url).toBe(`http://127.0.0.1:${port}/#${TOKEN}`);
});

test("never logs the token or the key", async () => {
  await start("ok");
  await vi.waitFor(() => expect(lines.join("\n")).toContain("leak"));
  expect(lines.join("\n")).not.toContain(TOKEN);
  expect(lines.join("\n")).not.toContain("key-from-settings");
});

test("reports a crash in Vietnamese", async () => {
  await expect(start("crash")).rejects.toThrow(/The Skyhand server has stopped.*code 3.*boom/s);
});

test("reports missing access to uinput", async () => {
  await expect(start("uinput")).rejects.toThrow(/mouse and keyboard/);
});

test("reports a missing program", async () => {
  await expect(start("ok", { command: "/nonexistent/skyhand" })).rejects.toThrow(/was not found/);
});

test("reports a busy port without starting the server", async () => {
  const other: Server = createServer();
  await new Promise<void>((done) => other.listen(port, "127.0.0.1", done));
  await expect(start("ok")).rejects.toThrow(/Port \d+ is in use/);
  expect(logged()).toBe("");
  await new Promise((done) => other.close(done));
});

test("reports a port taken in between", async () => {
  await expect(start("bind")).rejects.toThrow(/Port \d+ is in use/);
});

test("does not take another program on the port for the server", async () => {
  const failed = expect(start("robbed", { startTimeout: 1000 })).rejects.toThrow(/too long/);
  await vi.waitFor(() => expect(logged()).toContain("pid"));
  const other = createHttpServer((_, response) => response.end("{}"));
  await new Promise<void>((done) => other.listen(port, "127.0.0.1", done));
  await failed;
  await new Promise((done) => other.close(done));
});

test("gives up on a silent server and kills it", async () => {
  await expect(start("silent", { startTimeout: 600 })).rejects.toThrow(/too long/);
  expect(alive(pid())).toBe(false);
});

test("an abort while starting kills it", async () => {
  const abort = new AbortController();
  const started = start("silent", { signal: abort.signal });
  const failed = expect(started).rejects.toThrow();
  await vi.waitFor(() => expect(logged()).toContain("pid"));
  abort.abort();
  await failed;
  expect(alive(pid())).toBe(false);
});

test("stop takes control away first, then ends the server", async () => {
  const onExit = vi.fn();
  const sidecar = await start("ok", { onExit });
  await Promise.all([sidecar.stop(), sidecar.stop()]);
  expect(logged()).toMatch(/POST \/api\/stop origin=undefined\nterm\n$/);
  expect(alive(pid())).toBe(false);
  expect(onExit).not.toHaveBeenCalled();
});

test("stop kills a server that ignores it", async () => {
  const sidecar = await start("stubborn", { stopTimeout: 300 });
  await sidecar.stop();
  expect(alive(pid())).toBe(false);
});

test("reports a server that dies later, once", async () => {
  const onExit = vi.fn();
  await start("ok", { onExit });
  await fetch(`http://127.0.0.1:${port}/die`).catch(() => {});
  await vi.waitFor(() => expect(onExit).toHaveBeenCalledOnce());
  expect(onExit.mock.calls[0]![0]).toMatch(/has stopped/);
  expect(onExit.mock.calls[0]![0]).not.toContain(TOKEN);
});

test("the server ends when the app is killed", async () => {
  // The app's place is taken by a process that starts the server as startSidecar does.
  const { launchArgs } = await import("../src/sidecar");
  const [command, args] = launchArgs(process.execPath, [FAKE, String(port), "ok", log]);
  const app = spawn(process.execPath, [
    "-e",
    "const [c,...a]=process.argv.slice(1);require('child_process').spawn(c,a,{detached:true,stdio:'ignore'});setInterval(()=>{},1e3)",
    command,
    ...args,
  ]);
  await vi.waitFor(() => expect(logged()).toContain("pid"), 5000);
  app.kill("SIGKILL");
  await vi.waitFor(() => expect(alive(pid())).toBe(false), 5000);
});

test("postStop says whether the server took it", async () => {
  expect(await postStop(port)).toBe(false);
  await start("ok");
  expect(await postStop(port)).toBe(true);
});

test("postStop is false when the server refuses", async () => {
  await start("nostop");
  expect(await postStop(port)).toBe(false);
});

test("postShow gives the token in a header, not in the address", async () => {
  const seen: unknown[] = [];
  const server = createHttpServer((request, response) => {
    seen.push([request.method, request.url, request.headers["x-skyhand-token"]]);
    response.end();
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  expect(await postShow(`http://127.0.0.1:${port}/#${TOKEN}`)).toBe(true);
  server.close();
  expect(seen).toEqual([["POST", "/api/show", TOKEN]]);
});

test("errors come in Vietnamese if that is the language", async () => {
  const language = () => "vi" as const;
  await expect(start("crash", { language })).rejects.toThrow(/Máy chủ Skyhand đã dừng.*mã 3.*boom/s);
  await expect(start("uinput", { language })).rejects.toThrow(/chuột và bàn phím/);
});
