/** The Python server as a child process. Errors are Vietnamese and meant for the user. */

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";

export const PORT = 8765; // fixed in the server's settings
const HOST = "127.0.0.1";
const SETPRIV = "/usr/bin/setpriv";
const POLL = 100;
const OUTPUT_WAIT = 500; // for the last of stderr after the exit

export interface SidecarOptions {
  command: string; // an absolute path
  args?: string[];
  cwd: string; // its .env is read from here
  env?: Record<string, string | undefined>;
  port?: number;
  /** Kept out of the log and of errors, like the token. */
  secrets?: string[];
  /** Ends a start in progress. */
  signal?: AbortSignal;
  /** The server ended by itself, after it had started. */
  onExit?: (message: string) => void;
  log?: (line: string) => void;
  startTimeout?: number;
  stopTimeout?: number;
}

export interface Sidecar {
  /** Holds the token: never log it or put it in a command line. */
  url: string;
  stop(): Promise<void>;
}

/** Have the kernel end the server when the app dies without a chance to do it. */
export function launchArgs(command: string, args: string[]): [string, string[]] {
  if (!existsSync(SETPRIV)) return [command, args];
  return [SETPRIV, ["--pdeathsig", "TERM", "--", command, ...args]];
}

function call(method: string, port: number, path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const signal = AbortSignal.timeout(2000);
    const sent = request({ host: HOST, port, path, method, signal, agent: false }, (response) => {
      response.on("error", () => {}).resume();
      resolve(response.statusCode === 200);
    });
    sent.on("error", () => resolve(false)).end();
  });
}

/** Take control away from the model. False if no server confirmed it. */
export const postStop = (port = PORT): Promise<boolean> => call("POST", port, "/api/stop");

function portBusy(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", (error: NodeJS.ErrnoException) => resolve(error.code === "EADDRINUSE"));
    probe.listen({ host: HOST, port, exclusive: true }, () => probe.close(() => resolve(false)));
  });
}

const busy = (port: number) =>
  `Cổng ${port} đang được dùng, có thể bởi một skyhand khác. ` +
  "Hãy tắt nó (dịch vụ nền: systemctl --user stop skyhand) rồi thử lại.";

function describeExit(port: number, stderr: string[], code: number | null, signal: string | null): string {
  const text = stderr.join("\n");
  if (/address already in use/i.test(text)) return busy(port);
  if (text.includes("/dev/uinput")) {
    return (
      "skyhand chưa được phép điều khiển chuột và bàn phím (/dev/uinput). " +
      "Hãy cài luật udev theo README rồi khởi động lại máy."
    );
  }
  if (text.includes("GEMINI_API_KEY is not set")) return "Chưa có khoá API Gemini.";
  const last = stderr.findLast((line) => line.trim());
  return `Máy chủ skyhand đã dừng (${signal ?? `mã ${code}`}).${last ? `\n${last.slice(0, 300)}` : ""}`;
}

export async function startSidecar(options: SidecarOptions): Promise<Sidecar> {
  const { command, args = [], cwd, env, port = PORT, signal, startTimeout = 30_000, stopTimeout = 10_000 } = options;
  if (!existsSync(command)) throw new Error(`Không tìm thấy máy chủ skyhand (${command}).`);
  // Otherwise the page of whoever holds the port would be taken for ours.
  if (await portBusy(port)) throw new Error(busy(port));
  signal?.throwIfAborted();

  const child = spawn(...launchArgs(command, args), {
    cwd,
    env: env as NodeJS.ProcessEnv,
    detached: true, // Ctrl+C in a terminal reaches only the app, which then stops it in order
    stdio: ["ignore", "pipe", "pipe"],
  });
  const secrets = (options.secrets ?? []).filter(Boolean);
  const stderr: string[] = [];
  createInterface({ input: child.stderr! }).on("line", (raw) => {
    const line = secrets.reduce((text, secret) => text.replaceAll(secret, "[redacted]"), raw);
    stderr.push(line);
    if (stderr.length > 50) stderr.shift();
    options.log?.(line);
  });
  const url = new Promise<string>((resolve) => {
    // Never logged: this is where the token is.
    createInterface({ input: child.stdout! }).on("line", (line) => {
      const [, found, token] = /^Open (http:\/\/127\.0\.0\.1:\d+\/#([\w-]+))$/.exec(line) ?? [];
      if (!found || !token || new URL(found).origin !== `http://${HOST}:${port}`) return;
      secrets.push(token);
      resolve(found);
    });
  });

  let ended = false;
  const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
  const exited = new Promise<string>((resolve) => {
    child.once("error", (error: NodeJS.ErrnoException) => {
      ended = true;
      resolve(`Không chạy được máy chủ skyhand (${error.code}).`);
    });
    child.once("exit", async (code, killedBy) => {
      ended = true;
      await Promise.race([closed, sleep(OUTPUT_WAIT)]);
      resolve(describeExit(port, stderr, code, killedBy));
    });
  });

  let stopping: Promise<void> | null = null;
  const stop = () => (stopping ??= end(child, exited, () => ended, port, stopTimeout));

  const giveUp = new AbortController();
  const ready = async (): Promise<string> => {
    const found = await url;
    // It prints the URL before it listens.
    while (!(await call("GET", port, "/healthz"))) await sleep(POLL, undefined, { signal: giveUp.signal });
    return found;
  };
  try {
    const found = await Promise.race([
      ready(),
      exited.then((message) => Promise.reject(new Error(message))),
      sleep(startTimeout, undefined, { signal: giveUp.signal }).then(() =>
        Promise.reject(new Error("Máy chủ skyhand khởi động quá lâu.")),
      ),
      new Promise<never>((_, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true, signal: giveUp.signal });
      }),
    ]);
    void exited.then((message) => {
      if (!stopping) options.onExit?.(message);
    });
    return { url: found, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    giveUp.abort();
  }
}

async function end(
  child: ChildProcess,
  exited: Promise<string>,
  ended: () => boolean,
  port: number,
  timeout: number,
): Promise<void> {
  if (ended()) return;
  await postStop(port); // at once: the shutdown may take a while
  if (!ended()) child.kill("SIGTERM");
  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid!, "SIGKILL"); // with anything it started
    } catch {
      // it has just ended
    }
  }, timeout);
  await exited;
  clearTimeout(timer);
}
