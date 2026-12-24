/** What the .deb installs by itself and an AppImage cannot. */

import { accessSync, constants, existsSync } from "node:fs";
import { join } from "node:path";

const RULES = "60-skyhand-uinput.rules";

function allowed(path: string, mode: number): boolean {
  try {
    accessSync(path, mode);
    return true;
  } catch {
    return false;
  }
}

/** What to do before the server can work, in Vietnamese, or null. */
export function missingSetup(env: Record<string, string | undefined>, root = "/"): string | null {
  const steps: string[] = [];
  if (!(env.PATH ?? "").split(":").some((dir) => dir && allowed(join(dir, "wl-copy"), constants.X_OK))) {
    steps.push("Để gõ chữ, hãy cài wl-clipboard:\n\nsudo apt install wl-clipboard");
  }
  if (!allowed(join(root, "dev/uinput"), constants.W_OK)) {
    const installed = ["etc", "usr/lib"].some((dir) => existsSync(join(root, dir, "udev/rules.d", RULES)));
    steps.push(
      installed
        ? "Quyền điều khiển chuột và bàn phím chưa có hiệu lực: hãy khởi động lại máy."
        : "Để điều khiển chuột và bàn phím, hãy cài luật udev. Sau đó mọi chương trình trong phiên " +
            "đăng nhập của bạn đều giả lập được chuột và bàn phím:\n\n" +
            `echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/${RULES}\n` +
            "sudo udevadm control --reload && sudo udevadm trigger",
    );
  }
  return steps.length ? `skyhand cần thêm một bước.\n\n${steps.join("\n\n")}` : null;
}
