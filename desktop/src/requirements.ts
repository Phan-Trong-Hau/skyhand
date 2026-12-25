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

/** What to do before the server can work, or null. */
export function missingSetup(env: Record<string, string | undefined>, language: Language, root = "/"): string | null {
  const text = TEXT[language];
  const steps: string[] = [];
  if (!(env.PATH ?? "").split(":").some((dir) => dir && allowed(join(dir, "wl-copy"), constants.X_OK))) {
    steps.push(`${text.setupClipboard}\n\nsudo apt install wl-clipboard`);
  }
  if (!allowed(join(root, "dev/uinput"), constants.W_OK)) {
    const installed = ["etc", "usr/lib"].some((dir) => existsSync(join(root, dir, "udev/rules.d", RULES)));
    steps.push(
      installed
        ? text.setupRestart
        : `${text.setupRule}\n\n` +
            `echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/${RULES}\n` +
            "sudo udevadm control --reload && sudo udevadm trigger",
    );
  }
  return steps.length ? `${text.setup}\n\n${steps.join("\n\n")}` : null;
}
