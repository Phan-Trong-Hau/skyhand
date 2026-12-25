import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Level, LEVELS } from "../../web/src/lib/level";
import { EMPTY } from "../../web/src/playground/desktop";
import { asksFirst, type Job, JOBS } from "../../web/src/playground/script";
import { CODE } from "../../web/src/playground/session";
import { COPY } from "../src/copy";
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

it("answers with a code that the server takes in both languages, and the model says no word that approves", () => {
  const server = read("src/skyhand/language.py");
  expect(server.match(new RegExp(`^\\s+"${CODE}": \\{"${CODE}"`, "gm"))).toHaveLength(2);
  for (const { begin, done, refused } of Object.values<Job>(JOBS)) {
    const said = [begin, typeof done === "function" ? done(EMPTY) : done, refused];
    for (const { en, vi } of said) {
      expect(en).not.toMatch(/allow|approv/i);
      expect(vi).not.toMatch(/cho phép|đồng ý/i);
    }
  }
});

it("reaches nothing outside the page", () => {
  for (const file of ["session.ts", "script.ts", "desktop.ts", "main.tsx", "voice.ts"]) {
    expect(read(`web/src/playground/${file}`)).not.toMatch(/fetch\(|WebSocket|getUserMedia|getDisplayMedia|SpeechRecognition|SkyhandClient/);
  }
});

describe.each(["en", "vi"] as const)("on the %s page", (lang) => {
  const html = renderPage(lang);
  const { demo } = COPY[lang];

  it("is said to be a simulation, outside of what is shown only while it runs", () => {
    expect(demo.badge).toMatch(lang === "vi" ? /Mô phỏng/ : /Simulation/);
    expect(html).toMatch(new RegExp(`${demo.badge}</p>\\s*<div class="play">`));
  });

  it("has the app's window on a screen, a button to pause it, and a speaker that is off and not yet shown", () => {
    expect(html).toMatch(/class="sim-screen">[^]*<canvas[^]*<iframe/);
    expect(html).toMatch(/<button type="button" class="sim-play/);
    expect(html).toMatch(/<button type="button" class="sim-speaker[^>]* hidden aria-pressed="false"/);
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
