/** What the .deb installs by itself and an AppImage cannot. */

import { accessSync, constants, existsSync } from "node:fs";
import { join } from "node:path";
import { type Language, TEXT } from "./text";

const RULES = "60-skyhand-uinput.rules";

function allowed(path: string, mode: number): boolean {
  try {
    accessSync(path, mode);
    return true;
  } catch {
    return false;
  }
}

type Env = Record<string, string | undefined>;

export function missingClipboard(env: Env, language: Language): string | null {
  const found = (env.PATH ?? "").split(":").some((dir) => dir && allowed(join(dir, "wl-copy"), constants.X_OK));
  return found ? null : `${TEXT[language].setupClipboard}\n\nsudo apt install wl-clipboard`;
}

export function missingInput(language: Language, root = "/"): string | null {
  const text = TEXT[language];
  if (allowed(join(root, "dev/uinput"), constants.W_OK)) return null;
  if (["etc", "usr/lib"].some((dir) => existsSync(join(root, dir, "udev/rules.d", RULES)))) return text.setupRestart;
  return (
    `${text.setupRule}\n\n` +
    `echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/${RULES}\n` +
    "sudo udevadm control --reload && sudo udevadm trigger"
  );
}

/** What to do before the server can work, or null. */
export function missingSetup(env: Env, language: Language, root = "/"): string | null {
  const steps = [missingClipboard(env, language), missingInput(language, root)].filter(Boolean);
  return steps.length ? `${TEXT[language].setup}\n\n${steps.join("\n\n")}` : null;
}
