/** Runs in a frame of the landing page, built by site/. The page draws the desktop around it. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Window } from "../App";
import type { Session } from "../lib/useSkyhand";
import { drawDesktop, HEIGHT, type Lang, paints, WIDTH } from "./desktop";
import { fakeHistory } from "./history";
import { setLanguage, text } from "../lib/language";
import { JOB_NAMES, JOBS } from "./script";
import { PlaygroundSession } from "./session";

const lang: Lang = new URLSearchParams(location.search).get("lang") === "vi" ? "vi" : "en";
const origin = location.origin === "null" ? "*" : location.origin;
const tell = (message: object) => parent.postMessage({ skyhand: true, ...message }, origin);

const root = document.getElementById("root")!;
const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;

const session = new PlaygroundSession(
  lang,
  {
    moment: (moment) => tell({ moment }),
    armed: (armed) => tell({ armed }),
    desktop: (desktop, glide, click) => tell({ desktop, glide, click }),
    tour: (tour) => {
      // Nothing that it says or does by itself is read out; the page has a button to pause it.
      root.ariaHidden = tour === "playing" ? "true" : null;
      tell({ tour });
    },
    type: (draft) => {
      const box = document.querySelector("textarea");
      if (!box) return;
      setValue.call(box, draft);
      box.dispatchEvent(new Event("input", { bubbles: true })); // for React
    },
    press: (allow) => {
      const label = text().confirm[allow ? "allow" : "deny"];
      const buttons = document.querySelectorAll('[role="alertdialog"] button');
      for (const button of buttons) button.classList.toggle("tapped", button.textContent === label);
    },
  },
  (desktop) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
    drawDesktop(canvas.getContext("2d")!, { ...desktop, cursor: [2000, 2000] }, lang, paints());
    return new Promise((done) => canvas.toBlob(done));
  },
);

function Playground() {
  const [demo] = useState(session);
  const { state, screen } = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  useEffect(() => {
    const listen = ({ source, data }: MessageEvent) => {
      if (source !== parent || !data?.skyhand) return;
      if (data.play === true) demo.play();
      if (data.play === false) demo.hold();
      if (data.take || data.stop) demo.takeOver();
      if (data.stop) demo.stop();
    };
    // Before anything else hears of it. A finger that only scrolls the page makes no click.
    const mine = ({ isTrusted }: Event) => isTrusted && demo.takeOver();
    const kinds = ["click", "keydown", "focusin"] as const;
    for (const kind of kinds) addEventListener(kind, mine, true);
    addEventListener("message", listen);
    tell({ ready: true });
    void demo.start();
    return () => {
      removeEventListener("message", listen);
      for (const kind of kinds) removeEventListener(kind, mine, true);
    };
  }, [demo]);
  const { start, end, arm, stop, confirm, sendText, setMic, setSpeaker, micLevel, outLevel } = demo;
  const { setLevel, pause, resume, stopSharing, loadKey } = demo;
  const window: Session = {
    state, screen, start, end, arm, stop, confirm, sendText, setMic, setSpeaker, setLevel,
    pause, resume, stopSharing, loadKey, micLevel, outLevel,
  };
  return <Window session={window} suggestions={<Suggestions pick={demo.pick} />} />;
}

/** One line to swipe where there is little room. */
function Suggestions({ pick }: { pick: PlaygroundSession["pick"] }) {
  return (
    <div
      role="group"
      aria-label={lang === "vi" ? "Gợi ý" : "Suggestions"}
      className="flex shrink-0 flex-wrap gap-1.5 px-2.5 pb-2.5 pt-1 short:scroller short:flex-nowrap short:overflow-x-auto"
    >
      {JOB_NAMES.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => void pick(name)}
          className="press h-9 shrink-0 whitespace-nowrap rounded-full bg-control px-3.5 text-[13.5px] font-medium text-ink shadow-control hover:bg-control-hover"
        >
          {JOBS[name].label[lang]}
        </button>
      ))}
    </div>
  );
}

// The app focuses its message box and its sheets. Here that would pull the reader out of the page.
const { focus } = HTMLElement.prototype;
HTMLElement.prototype.focus = function (options) {
  if (document.hasFocus()) focus.call(this, options);
};

setLanguage(lang);
fakeHistory(null);
createRoot(root).render(<Playground />);
