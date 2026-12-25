import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Level, LEVELS } from "../../web/src/lib/level";
import { asksFirst, JOBS } from "../../web/src/playground/script";
import { COPY } from "../src/copy";
import { renderPage } from "../src/page";

const read = (path: string) => readFileSync(join(import.meta.dirname, "../..", path), "utf8");

it("asks for the same calls as the server", () => {
  const live = read("src/skyhand/live.py");
  const plain = /_PLAIN_CTRL_KEYS = \{([^}]*)\}/.exec(live)![1]!;
  expect(plain).not.toMatch(/KEY_S\b/);
  expect(/_SUBMIT_KEYS = \{([^}]*)\}/.exec(live)![1]).toMatch(/KEY_ENTER[^]*KEY_DELETE/);
  const asked = (level: Level) =>
    Object.values(JOBS).map(({ steps }) => steps.filter((s) => asksFirst(level, s.name, s.args("vi"))).length);
  expect(LEVELS.map((id) => asked(id))).toEqual([[3, 3, 3], [1, 1, 1], [0, 0, 0]]);
});

it("reaches nothing outside the page", () => {
  for (const file of ["session.ts", "script.ts", "desktop.ts", "main.tsx"]) {
    expect(read(`web/src/playground/${file}`)).not.toMatch(/fetch\(|WebSocket|getUserMedia|getDisplayMedia|SkyhandClient/);
  }
});

describe.each(["en", "vi"] as const)("on the %s page", (lang) => {
  const html = renderPage(lang, "try");
  const { demo } = COPY[lang];

  it("is said to be a simulation, before and while it runs", () => {
    expect(demo.badge).toMatch(lang === "vi" ? /Mô phỏng/ : /Simulation/);
    expect(demo.note).toMatch(lang === "vi" ? /không gửi gì đi/i : /sends nothing/i);
    expect(html).toContain(demo.badge);
    expect(html).toContain(demo.note);
  });

  it("offers every job in the words the script uses, and explains every moment", () => {
    expect(Object.keys(demo.jobs)).toEqual(Object.keys(JOBS));
    for (const name of Object.keys(JOBS)) expect(html).toContain(`data-job="${name}"`);
    const moments = /export type Moment =([^;]*);/.exec(read("web/src/playground/session.ts"))![1]!;
    expect(Object.keys(demo.moments)).toEqual([...moments.matchAll(/"(\w+)"/g)].map(([, name]) => name));
  });

  it("starts nothing before the script does", () => {
    expect(html).not.toMatch(/<iframe[^>]*\ssrc=/);
    expect(html).toMatch(/<div class="sim[^"]*" hidden/);
  });
});
