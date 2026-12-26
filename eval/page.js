// The test page of scripts/eval.py: shows one scene per task, and tells the
// harness everything it receives, which is how the harness knows where input goes.
"use strict";

const STATUS_MS = 200;
const FRAME_MS = 120;
const OVERVIEW = [384, 216]; // as in src/skyhand/frames.py
const OVERVIEW_TAG = 3; // no JPEG begins with it
const MAX_SIDE = 1536; // as the app sends
const $ = (id) => document.getElementById(id);
const stage = $("stage");

const token = location.hash.slice(1);
history.replaceState(null, "", "/");
const socket = new WebSocket(`ws://${location.host}/ws?token=${encodeURIComponent(token)}`);
const send = (message) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
};
const say = (text) => ($("message").textContent = text);

let video = null;
let running = false;

// --- is this page still all there is on the screen?

function covers() {
  return (
    document.fullscreenElement === document.documentElement &&
    document.visibilityState === "visible" &&
    document.hasFocus() &&
    Math.abs(innerWidth - screen.width) <= 1 &&
    Math.abs(innerHeight - screen.height) <= 1
  );
}
const status = () => running && send({ type: "status", ok: covers() });
setInterval(status, STATUS_MS);
for (const name of ["blur", "focus", "resize"]) addEventListener(name, status);
for (const name of ["visibilitychange", "fullscreenchange"])
  document.addEventListener(name, status);

// --- input, reported before the scene can react to it

const early = { capture: true, passive: true };
for (const name of ["pointermove", "pointerdown"]) {
  addEventListener(
    name,
    (e) =>
      send({
        type: "pointer",
        x: (e.clientX / innerWidth) * 1000,
        y: (e.clientY / innerHeight) * 1000,
      }),
    early,
  );
}
// Every button, also one pressed while another is held.
addEventListener("mousedown", () => send({ type: "down" }), early);
addEventListener("wheel", () => send({ type: "wheel" }), early);
addEventListener("keydown", (e) => e.repeat || send({ type: "key", code: e.code }), early);

// --- the scene

let task = null;
let events = [];
let drops = {};
let fields = []; // [id, read, initial value]
let lists = [];

function report() {
  if (task === null) return;
  const changed = fields.filter(([, read, initial]) => read() !== initial);
  send({
    type: "state",
    task,
    events,
    drops,
    fields: Object.fromEntries(changed.map(([id, read]) => [id, read()])),
    scroll: Object.fromEntries(lists.map(([id, box]) => [id, visibleRows(box)])),
  });
}

/** The first and last row that can be read in full. */
function visibleRows(box) {
  const frame = box.getBoundingClientRect();
  const seen = [...box.children].flatMap((row, i) => {
    const r = row.getBoundingClientRect();
    return r.top >= frame.top - 2 && r.bottom <= frame.bottom + 2 ? [i + 1] : [];
  });
  return [seen[0], seen.at(-1)];
}

function make(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function clickable(element, name) {
  const note = (kind) => {
    events.push(`${kind}:${name}`);
    report();
  };
  element.addEventListener("click", () => note("click"));
  element.addEventListener("dblclick", () => {
    events.splice(-2); // the two clicks it is made of
    note("double");
  });
  element.addEventListener("contextmenu", () => note("right"));
  return element;
}

function field(spec, input) {
  const toggle = spec.kind === "check" || spec.kind === "radio";
  if (toggle) input.checked = spec.checked === true;
  else input.value = spec.value ?? "";
  const read = () => (toggle ? input.checked : input.value);
  fields.push([spec.id, read, read()]);
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("input", report);
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat) return;
    events.push(`enter:${spec.id}`);
    report();
  });
  return toggle
    ? make("label", {}, input, spec.label)
    : make("label", { className: "field" }, spec.label, input);
}

function draggable(spec) {
  const element = make("div", { className: "item" }, spec.label);
  let from = null;
  element.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    from = [e.clientX - element.offsetLeft, e.clientY - element.offsetTop];
    element.setPointerCapture(e.pointerId);
  });
  element.addEventListener("pointermove", (e) => {
    if (!from) return;
    element.style.left = `${e.clientX - from[0]}px`;
    element.style.top = `${e.clientY - from[1]}px`;
  });
  element.addEventListener("pointerup", (e) => {
    if (!from) return;
    from = null;
    const box = document.elementsFromPoint(e.clientX, e.clientY).find((b) => b.dataset.box);
    if (box) drops[spec.id] = box.dataset.box;
    else delete drops[spec.id];
    report();
  });
  return element;
}

function build(spec) {
  switch (spec.kind) {
    case "button": {
      const button = make("button", { type: "button" }, spec.label);
      if (spec.color) {
        button.classList.add("color");
        button.style.background = spec.color;
      }
      return clickable(button, spec.id);
    }
    case "text":
      return field(spec, make("input", { type: "text" }));
    case "area":
      return field(spec, make("textarea", { rows: 4 }));
    case "check":
      return field(spec, make("input", { type: "checkbox" }));
    case "radio":
      return field(spec, make("input", { type: "radio", name: "radio" }));
    case "range":
      return field(spec, make("input", { type: "range", min: 0, max: 100 }));
    case "list": {
      const list = make("div", { className: "list" });
      for (let n = 1; n <= spec.rows; n++)
        list.append(clickable(make("div", {}, `${spec.label} ${n}`), `${spec.id}#${n}`));
      list.addEventListener("scroll", report);
      lists.push([spec.id, list]);
      return list;
    }
    case "item":
      return draggable(spec);
    case "box": {
      const box = make("div", { className: "box" }, spec.label);
      box.dataset.box = spec.id;
      return box;
    }
  }
  throw new Error(`unknown kind ${spec.kind}`);
}

function show(message) {
  events = [];
  drops = {};
  fields = [];
  lists = [];
  task = null; // no reports while it is half built
  stage.replaceChildren(
    ...message.elements.map((spec) => {
      const element = build(spec);
      element.classList.add("at");
      element.style.left = `${spec.x}%`;
      element.style.top = `${spec.y}%`;
      return element;
    }),
  );
  message.elements.forEach((spec, i) => {
    if (spec.at) stage.children[i].children[spec.at - 1].scrollIntoView({ block: "end" });
  });
  task = message.task;
  report();
}

// No browser menu, and no native drag, which would take the pointer away.
for (const name of ["contextmenu", "dragstart"])
  document.addEventListener(name, (e) => e.preventDefault());

// --- setting up

/** Whether the shared picture is of this very page: left magenta, right green. */
async function sharesThisPage() {
  $("check").hidden = false;
  try {
    const canvas = new OffscreenCanvas(4, 1);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    for (let i = 0; i < 20; i++) {
      await new Promise((done) => setTimeout(done, 150));
      context.drawImage(video, 0, 0, 4, 1);
      const [r1, g1, b1] = context.getImageData(0, 0, 1, 1).data;
      const [r2, g2, b2] = context.getImageData(3, 0, 1, 1).data;
      if (r1 > 180 && g1 < 90 && b1 > 180 && r2 < 90 && g2 > 180 && b2 < 90) return true;
    }
    return false;
  } finally {
    $("check").hidden = true;
  }
}

/** The picture small and grey after a tag byte, as web/src/lib/jpeg.ts makes it. */
function overview(canvas) {
  const small = new OffscreenCanvas(...OVERVIEW).getContext("2d", { willReadFrequently: true });
  small.imageSmoothingQuality = "medium";
  small.drawImage(canvas, 0, 0, ...OVERVIEW);
  const rgba = small.getImageData(0, 0, ...OVERVIEW).data;
  const out = new Uint8Array(rgba.length / 4 + 1);
  out[0] = OVERVIEW_TAG;
  for (let i = 1; i < out.length; i++) {
    const at = (i - 1) * 4;
    out[i] = (rgba[at] * 77 + rgba[at + 1] * 150 + rgba[at + 2] * 29) >> 8;
  }
  return out;
}

async function streamFrames() {
  while (running) {
    const started = performance.now();
    if (covers() && video.videoWidth) {
      const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const canvas = new OffscreenCanvas(
        Math.round(video.videoWidth * scale),
        Math.round(video.videoHeight * scale),
      );
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.7 });
      if (running && covers() && socket.readyState === WebSocket.OPEN) {
        socket.send(overview(canvas));
        socket.send(blob);
      }
    }
    const wait = FRAME_MS - (performance.now() - started);
    await new Promise((done) => setTimeout(done, Math.max(0, wait)));
  }
}

function finish(text) {
  running = false;
  task = null;
  for (const track of video?.srcObject?.getTracks() ?? []) track.stop();
  for (const id of ["stage", "banner"]) $(id).hidden = true;
  $("setup").hidden = false;
  for (const id of ["share", "start"]) $(id).disabled = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  say(text);
}

$("share").addEventListener("click", async () => {
  try {
    const screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 10, displaySurface: "monitor" },
    });
    const [track] = screen.getVideoTracks();
    if ((track.getSettings().displaySurface ?? "monitor") !== "monitor") {
      track.stop();
      return say("Choose the whole screen, not a window or a tab.");
    }
    video = make("video", { muted: true, srcObject: screen });
    await video.play();
    track.addEventListener("ended", () => {
      if (!running) return;
      send({ type: "status", ok: false });
      finish("Screen sharing has stopped.");
    });
    $("share").disabled = true;
    $("start").disabled = false;
    say("Click button 2, then leave the mouse and keyboard alone.");
  } catch {
    say("The screen could not be shared.");
  }
});

$("start").addEventListener("click", async () => {
  $("start").disabled = true;
  const again = async (text) => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    $("start").disabled = false;
    say(text);
  };
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    return again("Could not go full screen.");
  }
  if (!(await sharesThisPage()))
    return again("The shared picture is not of the screen with this page. Reload the page and choose again.");
  if (!covers()) return again("The page does not cover the whole screen or does not have the focus.");
  $("setup").hidden = true;
  stage.hidden = false;
  $("banner").hidden = false;
  running = true;
  status();
  send({ type: "ready" });
  streamFrames().catch(() => finish("The picture of the screen could not be sent."));
});

socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (message.type === "scene") show(message);
  else if (message.type === "done") finish(message.text);
});
socket.addEventListener("close", () => finish("Disconnected. See the result in the terminal."));
