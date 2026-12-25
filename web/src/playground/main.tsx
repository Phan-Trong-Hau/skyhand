/** Runs in a frame of the landing page, built by site/. The page draws the desktop next to it. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Window } from "../App";
import type { Session } from "../lib/useSkyhand";
import { drawDesktop, HEIGHT, type Lang, paints, WIDTH } from "./desktop";
import { fakeHistory } from "./history";
import { setLanguage } from "../lib/language";
import { isJob } from "./script";
import { PlaygroundSession } from "./session";

const lang: Lang = new URLSearchParams(location.search).get("lang") === "vi" ? "vi" : "en";
const origin = location.origin === "null" ? "*" : location.origin;
const tell = (message: object) => parent.postMessage({ skyhand: true, ...message }, origin);

const session = new PlaygroundSession(
  lang,
  {
    moment: (moment) => tell({ moment }),
    armed: (armed) => tell({ armed }),
    desktop: (desktop, glide, click) => tell({ desktop, glide, click }),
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
      if (isJob(data.job)) void demo.pick(data.job);
      if (data.stop) demo.stop();
    };
    addEventListener("message", listen);
    tell({ ready: true });
    void demo.start();
    return () => removeEventListener("message", listen);
  }, [demo]);
  const { start, end, arm, stop, confirm, sendText, setMic, setSpeaker, micLevel, outLevel } = demo;
  const { setLevel, pause, resume, stopSharing, loadKey } = demo;
  const window: Session = {
    state, screen, start, end, arm, stop, confirm, sendText, setMic, setSpeaker, setLevel,
    pause, resume, stopSharing, loadKey, micLevel, outLevel,
  };
  return <Window session={window} />;
}

// The app focuses its message box and its sheets. Here that would pull the reader out of the page.
const { focus } = HTMLElement.prototype;
HTMLElement.prototype.focus = function (options) {
  if (document.hasFocus()) focus.call(this, options);
};

setLanguage(lang);
fakeHistory(null);
createRoot(document.getElementById("root")!).render(<Playground />);
