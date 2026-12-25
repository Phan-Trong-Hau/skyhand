/**
 * The objects on the three cards: a monitor with a viewfinder over it, a mouse with its pointer, and a keyboard.
 * One WebGL canvas, never shown, draws them all; each card gets a copy of its picture.
 */
import { drawn, held, KEYS, laid, MIDDLE, ROW, SCALE, settle, spring } from "../keys";
import { colors, context, painter, whileAwake } from "./painter";

export type CardArt = "see" | "touch" | "type";

const COMMON = `
precision highp float;
uniform vec2 uSize, uPointer;
uniform float uTime, uTurn;
uniform vec3 uDark, uSea, uPaper, uDeep, uPale;

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,-s, 0.,s,c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0.,s, 0.,1.,0., -s,0.,c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c,-s,0., s,c,0., 0.,0.,1.); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
vec2 nearer(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
`;

/** Each scene gives map() (distance, material) and paint() (colour, gloss) between these two. */
const RENDER = `
vec3 normalAt(vec3 p) {
  vec2 e = vec2(.0025, -.0025);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}
float shadow(vec3 p, vec3 l) {
  float s = 1., t = .04;
  for (int i = 0; i < 14; i++) {
    float d = map(p + l * t).x;
    s = min(s, 7. * d / t);
    t += clamp(d, .05, .3);
    if (s < .02) break;
  }
  return clamp(s, 0., 1.);
}
vec3 room(vec3 d) {
  vec3 c = mix(uDeep, uPale, smoothstep(-.7, .9, d.y));
  c += uPaper * smoothstep(.72, .86, dot(d, normalize(vec3(-.5, .75, .5)))) * .75;
  c += uPale * smoothstep(.2, .9, d.x) * .22;
  return c;
}
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uSize) / min(uSize.x, uSize.y);
  vec3 ro = vec3(0., 0., 7.), rd = normalize(vec3(p * .3, -1.4));
  float t = 4.4, near = 1e3, at = t, pixel = .43 / min(uSize.x, uSize.y);
  for (int i = 0; i < 72; i++) {
    float d = map(ro + rd * t).x;
    if (d / t < near) { near = d / t; at = t; }
    if (d < .0012 * t || t > 10.) break;
    t += d * .85;
  }
  float cover = 1. - smoothstep(0., pixel * 1.5, near - .0012);
  if (cover <= 0.) { gl_FragColor = vec4(0.); return; }
  vec3 q = ro + rd * at, n = normalAt(q), l = normalize(vec3(-.5, .8, .65));
  float m = map(q).y;
  vec4 k = paint(q, m, n);
  float light = max(dot(n, l), 0.), lit = light * shadow(q + n * .02, l);
  float hollow = clamp(map(q + n * .14).x / .14, 0., 1.) * .6 + .4;
  float rim = pow(1. - max(dot(n, -rd), 0.), 4.);
  vec3 r = reflect(rd, n);
  vec3 shade = mix(uPale, uPaper, .45) * (.52 + .2 * n.y) * hollow; // light from all round
  vec3 c = k.rgb * (uPaper * lit * .72 + shade);
  c = mix(c, room(r), (.05 + .5 * rim) * k.a * hollow);
  c += uPaper * pow(max(dot(r, l), 0.), 60.) * .8 * k.a * lit;
  c += uPale * rim * .12;
  gl_FragColor = vec4(c * cover, cover);
}`;

/**
 * A monitor whose desktop has two windows. A viewfinder wanders over it, or goes where the pointer is, and a light reads
 * what it frames. The screen `shines`: nothing throws a shadow on it. (Comments in the shader itself would be shipped.)
 */
const SEE = `
const vec2 GLASS = vec2(1.2, .74);
bool shines = false;
float plate(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float solid(float flat2, float z, float r) { vec2 h = vec2(flat2, z) + r; return min(max(h.x, h.y), 0.) + length(max(h, 0.)) - r; }
vec3 inScreen(vec3 p) {
  return rotX(-.16 + uPointer.y * .16) * rotY(.34 - uPointer.x * .3 + .05 * sin(uTime * .7) + uTurn * .6) * (p * 1.04 - vec3(0., .2 + .03 * sin(uTime * .9), 0.));
}
vec2 aim() { return clamp(vec2(.4 * sin(uTime * .8), .17 * sin(uTime * 1.3 + .6)) + uPointer * vec2(.8, .5), vec2(-.6, -.3), vec2(.6, .3)); }
vec2 map(vec3 p) {
  if (shines) return vec2(1.);
  vec3 q = inScreen(p);
  float body = solid(plate(q.xy, GLASS + .1, .17), abs(q.z) - .08, .04);
  vec2 d = vec2(body, 1.);
  d = nearer(d, vec2(box(q - vec3(0., -1.02, -.1), vec3(.15, .28, .05), .04), 1.));
  d = nearer(d, vec2(solid(plate(q.xz - vec2(0., .02), vec2(.52, .34), .16), abs(q.y + 1.3) - .045, .03), 1.));
  vec3 f = vec3(abs(q.xy - aim()) - vec2(.5, .36), q.z - .26);
  float corner = min(length(f - vec3(clamp(f.x, -.2, 0.), 0., 0.)), length(f - vec3(0., clamp(f.y, -.2, 0.), 0.))) - .045;
  return nearer(d, vec2(corner, 2.));
}
float ink(float d) { return smoothstep(.012, 0., d); }
vec3 window(vec3 c, vec2 w, vec2 b) {
  float edge = plate(w, b, .06);
  c *= mix(.82, 1., smoothstep(0., .07, edge));
  return mix(c, mix(uPaper, uPale, step(b.y - .12, w.y)), ink(edge));
}
vec3 desktop(vec2 s) {
  vec3 c = mix(uSea, uPale, .5 + .25 * s.y);
  c = mix(c, uPaper, ink(plate(s - vec2(0., -.63), vec2(.34, .055), .05)));
  vec2 w = s - vec2(-.36, .08);
  c = window(c, w, vec2(.66, .47));
  c = mix(c, mix(uDark, uPale, .62), ink(plate(vec2(w.x + .2, abs(w.y - .09) - .07), vec2(.36 - .5 * w.y, .024), .02)));
  c = mix(c, uSea, ink(plate(w - vec2(-.36, -.29), vec2(.2, .075), .07)));
  c = mix(c, uSea, ink(length(w - vec2(-.56, .41)) - .024));
  w = s - vec2(.66, -.08);
  c = window(c, w, vec2(.4, .36));
  vec3 view = mix(uSea, mix(uSea, uPaper, .72), smoothstep(0., .012, w.y + .08 - .07 * sin(w.x * 9.)));
  return mix(c, view, ink(plate(w - vec2(0., -.05), vec2(.32, .23), .04)));
}
vec4 paint(vec3 p, float m, vec3 n) {
  if (m > 1.5) return vec4(uSea, 1.);
  vec3 q = inScreen(p);
  float bezel = plate(q.xy, GLASS, .09);
  if (q.z < .03 || bezel > .006) return vec4(uPaper, .8);
  shines = true;
  vec2 f = q.xy - aim();
  float inside = smoothstep(.01, -.01, plate(f, vec2(.5, .36), .03));
  vec3 c = desktop(q.xy);
  c = mix(mix(c, uSea, .14) * 1.05, c * 1.3, inside);
  float sweep = f.y - .5 * cos(uTime * 1.6);
  c = mix(c, mix(uSea, uPaper, .55), inside * .5 * smoothstep(.12, 0., abs(sweep)));
  return vec4(mix(c, uPaper, smoothstep(-.006, .006, bezel)), .35);
}`;

const TOUCH = `
uniform float uPress;
mat3 hold() { return rotX(-.55 + uPointer.y * .22) * rotY(.14 - uPointer.x * .35) * rotZ(-.38 + uTurn * .5); }
vec3 slide() { return vec3(.12 * sin(uTime * .9), .1 * cos(uTime * .7), 0.); }
vec3 inMouse(vec3 p) { return hold() * (p * 1.08 - vec3(.45, -.16, 0.) - slide()); }
vec3 inPointer(vec3 p) {
  vec3 q = p - vec3(-.8, .62, .55) - slide() * 1.8 + vec3(0., 0., .3 * uPress);
  return rotX(-.3 + uPointer.y * .25) * rotY(.36 - uPointer.x * .4) * rotZ(-.06 + uTurn * .4) * q;
}
float mouse(vec3 q) {
  // x across, y along (buttons at +y), z up.
  vec3 r = vec3(.74, 1.08, .5);
  vec3 s = q; s.z = max(s.z, 0.);
  float a = length(s / r), b = length(s / (r * r));
  float egg = a * (a - 1.) / b, brick = box(q, vec3(.6, .96, .6), .4), soft = max(.22 - abs(egg - brick), 0.) / .22;
  float body = max(egg, brick) + soft * soft * .055;
  body = max(body, -q.z - .06);
  float button = step(0., -q.x) * smoothstep(.05, .3, q.y);
  body += .035 * uPress * button;
  float seam = max(abs(q.x) - .012, .16 - q.y);
  body = max(body, -max(seam, .16 - q.z));
  float across = max(abs(q.y - .16) - .01, .1 - q.z);
  return max(body, -across) * .8;
}
float pointer(vec3 p) {
  // The arrow of every desktop, as a solid.
  vec2 q = p.xy - vec2(-.3, .42), a = vec2(0.), b = vec2(.3, -.98), c = vec2(.45, -.55), d = vec2(.86, -.36);
  vec2 v[4]; v[0] = a; v[1] = b; v[2] = c; v[3] = d;
  float s = 1., e = dot(q, q);
  for (int i = 0; i < 4; i++) {
    vec2 one = v[i], two = i == 0 ? d : i == 1 ? a : i == 2 ? b : c;
    vec2 g = two - one, w = q - one, o = w - g * clamp(dot(w, g) / dot(g, g), 0., 1.);
    e = min(e, dot(o, o));
    bvec3 k = bvec3(q.y >= one.y, q.y < two.y, g.x * w.y > g.y * w.x);
    if (all(k) || all(not(k))) s = -s;
  }
  vec2 h = vec2(s * sqrt(e), abs(p.z) - .1);
  return min(max(h.x, h.y), 0.) + length(max(h, 0.)) - .055;
}
vec2 map(vec3 p) {
  vec3 q = inMouse(p);
  vec2 d = vec2(mouse(q), 1.);
  vec3 w = q - vec3(0., .52, .38);
  vec2 ring = vec2(length(w.yz) - .15, abs(w.x) - .055);
  d = nearer(d, vec2(min(max(ring.x, ring.y), 0.) + length(max(ring, 0.)) - .02, 2.));
  return nearer(d, vec2(pointer(inPointer(p)), 3.));
}
vec4 paint(vec3 p, float m, vec3 n) {
  if (m < 1.5) {
    vec3 q = inMouse(p);
    float left = step(q.x, 0.) * step(.16, q.y);
    return vec4(mix(uPaper, uSea, left * clamp(uPress, 0., 1.) * .75), .8);
  }
  if (m < 2.5) return vec4(uSea * (.85 + .15 * sin(atan(inMouse(p).z - .38, inMouse(p).y - .52) * 26. + uTime)), 1.);
  return vec4(abs(inPointer(p).z) > .125 ? uSea : mix(uSea, uPaper, .75), 1.);
}`;

const glsl = (value: number) => value.toFixed(3);
/** What is printed on the caps, for each key's width of 1. */
const PRINT = 72;
const PRINTED = { width: 10 * PRINT, height: Math.round(4 * ROW * PRINT) };

const TYPE = `
uniform sampler2D uWords;
uniform vec3 uHeld;
const float ROW = ${glsl(ROW)};
vec3 onBoard(vec3 p) { return rotX(uHeld.x) * rotY(uHeld.y) * rotZ(uHeld.z) * p; }
vec3 inBoard(vec3 p) { return onBoard(p - vec3(${MIDDLE.map(glsl).join()})) * ${glsl(SCALE)}; }
/** The key whose place this is: its middle, half its width, and its number in KEYS (src/keys.ts). */
vec4 keyAt(vec2 q) {
  float row = clamp(floor(2. - q.y / ROW), 0., 3.), y = (1.5 - row) * ROW;
  if (row < 1.5) {
    float n = 10. - row, i = clamp(floor(q.x + n * .5), 0., n - 1.);
    return vec4(i - n * .5 + .5, y, .5, row * 10. + i);
  }
  if (abs(q.x) > 3.5) return vec4(4.25 * sign(q.x), y, .75, row < 2.5 ? (q.x < 0. ? 19. : 27.) : (q.x < 0. ? 28. : 30.));
  if (row > 2.5) return vec4(0., y, 3.5, 29.);
  float i = clamp(floor(q.x + 3.5), 0., 6.);
  return vec4(i - 3., y, .5, 20. + i);
}
/** How far it is down: the lowest line of the picture of the words holds that. */
float downAt(float key) { return texture2D(uWords, vec2((key + .5) / ${glsl(PRINTED.width)}, .5 / ${glsl(PRINTED.height)})).a * 2. - .5; }
vec2 map(vec3 p) {
  vec3 q = inBoard(p);
  vec4 key = keyAt(q.xy);
  vec2 d = vec2(box(q + vec3(0., 0., .5), vec3(5.45, 2.62, .32), .3), 40.);
  vec3 k = q - vec3(key.xy, -.3 * downAt(key.w));
  vec2 size = vec2(key.z - .05, ROW * .5 - .05);
  float slope = .16 * (k.z + .3); // narrower at the top
  float hollow = .07 * (1. - min(dot(k.xy / size, k.xy / size), 1.)) * step(0., k.z); // for a finger
  d = nearer(d, vec2(box(k + vec3(0., 0., hollow), vec3(size - max(slope, 0.), .42), .15) * .9, key.w));
  // The next key may be higher than this one: never step far into its place.
  vec2 left = vec2(key.z, ROW * .5) - abs(q.xy - key.xy);
  float edge = min(left.x, left.y);
  if (edge > 0.) d.x = min(d.x, length(vec2(edge, max(q.z - .5, 0.))) + .12);
  return vec2(d.x / ${glsl(SCALE)}, d.y);
}
vec4 paint(vec3 p, float m, vec3 n) {
  if (m > 35.) return vec4(mix(uDark, uPale, .16), .7);
  vec3 q = inBoard(p);
  bool space = m > 28.5 && m < 29.5, other = m > 18.5 && m < 19.5 || m > 26.5 && !space;
  vec3 c = space ? uSea : other ? uPale : uPaper;
  c = mix(c, space ? uPale : mix(uSea, uPaper, .3), clamp(downAt(m), 0., 1.) * (space ? .3 : .85));
  float ink = texture2D(uWords, vec2(q.x / 10. + .5, q.y / (4. * ROW) + .5)).a * smoothstep(.6, .9, onBoard(n).z);
  return vec4(mix(c, uDark, ink), .6);
}`;

/** Makes the picture of the words, of which only the alpha is used, and returns what writes into it how far the keys are down. */
function words(gl: WebGLRenderingContext) {
  const canvas = Object.assign(document.createElement("canvas"), PRINTED);
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const { id, row, x, half } of KEYS) {
    const size = id === "esc" ? 28 : /[a-z]$/.test(id) && id !== "back" ? 36 : 52;
    ctx.font = `600 ${size}px "Inter Variable", sans-serif`;
    ctx.fillText(id === "esc" ? id : id === "back" ? "\u2190" : id.toUpperCase(), (x + 5) * PRINT, (row + 0.5) * ROW * PRINT, half * 1.6 * PRINT);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const line = new Uint8ClampedArray(KEYS.length * 4);
  return (caps: readonly { at: number }[]) => {
    caps.forEach(({ at }, i) => (line[i * 4 + 3] = (at + 0.5) * 127.5));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KEYS.length, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(line.buffer));
  };
}

/** 0 to 1 and back, once in `every` seconds, for a short while from `from`. */
const tap = (time: number, every: number, from: number) => {
  const t = (((time - from) % every) + every) % every;
  return t < 0.42 ? Math.sin((t / 0.42) * Math.PI) ** 2 : 0;
};

export interface Card {
  /** The card, which feels the pointer. */
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  art: CardArt;
  /** Turned by the page's scroll, from -1 to 0. */
  state: { turn: number };
}

/** Brings the cards to life. False if this browser cannot, and nothing has changed. */
export async function cards(all: readonly Card[]): Promise<false | (() => void)[]> {
  const hidden = document.createElement("canvas");
  const gl = context(hidden);
  if (!gl) return false;
  await document.fonts.load('600 92px "Inter Variable"', "esc").catch(() => {});
  const push = words(gl);
  const shaders = { see: SEE, touch: TOUCH, type: TYPE };
  const palette = colors(document.body, ["graphite", "sea", "paper"]);
  const between = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
  const shared = {
    uDark: palette.graphite,
    uSea: palette.sea,
    uPaper: palette.paper,
    uDeep: between(palette.graphite, palette.paper, 0.12),
    uPale: between(palette.graphite, palette.paper, 0.76),
  };
  const wakers: (() => void)[] = [];
  for (const { root, canvas, art, state } of all) {
    const draw = await painter(gl, COMMON + shaders[art] + RENDER);
    const ctx = canvas.getContext("2d")!;
    const pointer = { x: 0, y: 0, toX: 0, toY: 0 };
    const button = { at: 0, speed: 0 };
    let time = 2;
    let pressed = 0;
    let shows = true; // clicks by itself, until the reader does
    const keys = root.querySelector<HTMLElement>(".keys");
    const paint = () => {
      const { width, height } = canvas;
      if (!width || gl.isContextLost()) return;
      if (hidden.width < width || hidden.height < height) {
        hidden.width = Math.max(hidden.width, width);
        hidden.height = Math.max(hidden.height, height);
      }
      const board = held(pointer.x, pointer.y, state.turn);
      if (keys) keys.style.transform = laid(board, canvas.clientWidth, canvas.clientHeight);
      draw(width, height, {
        ...shared,
        uTime: time,
        uTurn: state.turn,
        uPointer: [pointer.x, pointer.y],
        ...(art === "touch" && { uPress: button.at + (shows ? tap(time, 2.4, 0.4) : 0) }),
        ...(art === "type" && { uHeld: board }),
      });
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(hidden, 0, hidden.height - height, width, height, 0, 0, width, height);
    };
    const wake = whileAwake(root, (seconds, speed) => {
      time += seconds * speed;
      const ease = 1 - Math.exp(-seconds * 6);
      pointer.x += (pointer.toX - pointer.x) * ease;
      pointer.y += (pointer.toY - pointer.y) * ease;
      if (art === "touch") spring(button, pressed, seconds);
      if (art === "type") push(settle(seconds));
      paint();
    });
    new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      paint();
    }).observe(canvas);
    root.addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
      if (pointerType === "touch") return;
      const box = root.getBoundingClientRect();
      pointer.toX = ((clientX - box.left) / box.width) * 2 - 1;
      pointer.toY = 1 - ((clientY - box.top) / box.height) * 2;
      wake();
    });
    root.addEventListener("pointerleave", () => {
      pointer.toX = pointer.toY = 0;
      wake(1800);
    });
    if (art === "touch") {
      const click = (to: number) => () => {
        if (to === pressed) return;
        pressed = to;
        shows = false;
        wake(1800);
      };
      root.addEventListener("pointerdown", click(1));
      for (const name of ["pointerup", "pointercancel", "blur"]) addEventListener(name, click(0));
    }
    if (art === "type") push(settle(0));
    root.classList.add("live");
    paint();
    if (art === "type") drawn(wake);
    wakers.push(wake);
  }
  return wakers;
}
