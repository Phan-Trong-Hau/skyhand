import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Level, LEVELS } from "../../web/src/lib/level";
import { type Desktop, EMPTY } from "../../web/src/playground/desktop";
import { asksFirst, type Job, JOBS } from "../../web/src/playground/script";
import { COPY } from "../src/copy";
import { chord } from "../src/chord";
import { laptop } from "../src/laptop";
import { renderPage } from "../src/page";

const read = (path: string) => readFileSync(join(import.meta.dirname, "../..", path), "utf8");

it("asks for the same calls as the server", () => {
  const live = read("src/skyhand/live.py");
  const plain = /_PLAIN_CTRL_KEYS = \{([^}]*)\}/.exec(live)![1]!;
  expect(plain).not.toMatch(/KEY_S\b/);
  expect(/_SUBMIT_KEYS = \{([^}]*)\}/.exec(live)![1]).toMatch(/KEY_ENTER[^]*KEY_DELETE/);
  const asked = (level: Level) =>
    Object.entries<Job>(JOBS).map(([name, { steps }]) => [name, steps.filter((s) => asksFirst(level, s.name, s.args("vi"))).length]);
  expect(LEVELS.map((id) => Object.fromEntries(asked(id)))).toEqual([
    { write: 3, open: 1, scroll: 1, search: 3, remind: 3, remove: 3, look: 0 },
    { write: 1, open: 0, scroll: 0, search: 1, remind: 1, remove: 1, look: 0 },
    { write: 0, open: 0, scroll: 0, search: 0, remind: 0, remove: 0, look: 0 },
  ]);
});

it("lights the keys that skyhand presses, and pastes text as it does", () => {
  const drawn = JSON.parse(/data-keys="([^"]+)"/.exec(laptop(""))![1]!.replaceAll("&quot;", '"')) as Record<string, string>;
  for (const [name, job] of Object.entries<Job>(JOBS)) {
    let desktop: Desktop = EMPTY;
    for (const step of job.steps) {
      const next = step.change(desktop, "en");
      const expected = { click: [], scroll: [], type_text: ["ctrl", "v"], press_keys: step.args("en").keys }[step.name];
      expect(chord(desktop, next), `${name}: ${step.name}`).toEqual(expected);
      for (const key of chord(desktop, next)) expect(drawn[key]).toMatch(/^M[^NaN]+z$/);
      desktop = next;
    }
  }
});

it("reaches nothing outside the page", () => {
  for (const file of ["session.ts", "script.ts", "desktop.ts", "main.tsx"]) {
    expect(read(`web/src/playground/${file}`)).not.toMatch(/fetch\(|WebSocket|getUserMedia|getDisplayMedia|SkyhandClient/);
  }
});

describe.each(["en", "vi"] as const)("on the %s page", (lang) => {
  const html = renderPage(lang);
  const { demo } = COPY[lang];

  it("is said to be a simulation, outside of what is shown only while it runs", () => {
    expect(demo.badge).toMatch(lang === "vi" ? /Mô phỏng/ : /Simulation/);
    expect(html).toMatch(new RegExp(`${demo.badge}</p>\\s*<div class="play">`));
  });

  it("has the app's window on the laptop's screen, and a button to pause it", () => {
    expect(html).toMatch(/class="sim-screen">[^]*<canvas[^]*<iframe[^]*<svg[^>]*class="base"/);
    expect(html).toMatch(/<button type="button" class="sim-play/);
  });

  it("explains every moment", () => {
    const moments = /export type Moment =([^;]*);/.exec(read("web/src/playground/session.ts"))![1]!;
    expect(Object.keys(demo.moments)).toEqual([...moments.matchAll(/"(\w+)"/g)].map(([, name]) => name));
  });

  it("starts nothing before the script does", () => {
    expect(html).not.toMatch(/<iframe[^>]*\ssrc=/);
    expect(html).toMatch(/<div class="sim[^"]*" hidden/);
  });
});
