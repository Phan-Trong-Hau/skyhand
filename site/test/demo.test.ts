import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Level, LEVELS } from "../../web/src/lib/level";
import { type Desktop, EMPTY } from "../../web/src/playground/desktop";
import { asksFirst, JOBS } from "../../web/src/playground/script";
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
    Object.values(JOBS).map(({ steps }) => steps.filter((s) => asksFirst(level, s.name, s.args("vi"))).length);
  expect(LEVELS.map((id) => asked(id))).toEqual([[3, 3, 3], [1, 1, 1], [0, 0, 0]]);
});

it("lights the keys that skyhand presses, and pastes text as it does", () => {
  const drawn = JSON.parse(/data-keys="([^"]+)"/.exec(laptop(""))![1]!.replaceAll("&quot;", '"')) as Record<string, string>;
  for (const [name, job] of Object.entries(JOBS)) {
    let desktop: Desktop = EMPTY;
    for (const step of job.steps) {
      const next = step.change(desktop, "en");
      const expected = { click: [], type_text: ["ctrl", "v"], press_keys: step.args("en").keys }[step.name];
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
