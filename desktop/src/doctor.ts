/** `skyhand --doctor`: whether this computer is ready, for a terminal. Never prints the API key. */

import { missingClipboard, missingInput } from "./requirements";
import { knownKeys } from "./settings";
import { isServing, PORT, portBusy } from "./sidecar";
import { type Language, TEXT } from "./text";

export interface Machine {
  env: Record<string, string | undefined>;
  config: string; // skyhand's own directory
  language: Language;
  sandboxed: boolean; // false if the AppImage's launcher found no user namespaces
  root?: string;
  port?: number;
}

/** One line for each check, and whether all of them passed. */
export async function doctor(machine: Machine): Promise<{ lines: string[]; ok: boolean }> {
  const { env, config, language, sandboxed, root, port = PORT } = machine;
  const text = TEXT[language];
  const running = await isServing(port);
  const wayland = env.XDG_SESSION_TYPE === "wayland" && Boolean(env.WAYLAND_DISPLAY);
  const problems: Record<string, string | null> = {
    sandbox: sandboxed ? null : text.noSandbox,
    wayland: wayland ? null : text.notWayland,
    "wl-copy": missingClipboard(env, language),
    uinput: missingInput(language, root),
    "api-key": knownKeys(config, env).length ? null : text.noKey,
    port: !running && (await portBusy(port)) ? text.portBusy(port) : null,
  };
  const lines = Object.entries(problems).map(([name, problem]) =>
    problem ? `FAIL  ${name}: ${problem}` : `ok    ${name}${name === "port" && running ? ` (${text.running})` : ""}`,
  );
  return { lines, ok: Object.values(problems).every((problem) => !problem) };
}
