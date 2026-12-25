/**
 * The objects on the three cards: an eye among screens, a mouse with its pointer, and keys.
 * One WebGL canvas, never shown, draws them all; each card gets a copy of its picture.
 */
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

const SEE = `
vec3 pane(int i) {
  float a = float(i) * 2.0944 + .55 + uTurn * .8;
  return vec3(cos(a) * 1.22, sin(a) * .95, -.85 + .3 * sin(a + 1.) + .05 * sin(uTime + a));
}
vec3 inPane(vec3 p, int i) { return rotY(.3 - uPointer.x * .25) * rotX(-.12 + uPointer.y * .2) * (p - pane(i)); }
mat3 gaze() {
  return rotX(clamp(-uPointer.y * .5 - .12 * cos(uTime * .6), -.6, .6)) * rotY(clamp(-uPointer.x * .7 + .22 * sin(uTime * .8), -.8, .8) - uTurn * .5);
}
vec2 map(vec3 p) {
  vec3 e = gaze() * p;
  vec2 d = vec2(length(e * vec3(1., 1., 1.12)) - .7, 1.);
  vec2 rim = vec2(length(e.xy) - .74, e.z - .12);
  d = nearer(d, vec2(length(max(abs(rim) - vec2(.05, .16), 0.)) - .07, 1.7)); // the mount
  for (int i = 0; i < 3; i++) d = nearer(d, vec2(box(inPane(p, i), vec3(.56, .36, .035), .035), 2. + float(i)));
  return d;
}
vec4 paint(vec3 p, float m, vec3 n) {
  if (m > 1.6 && m < 1.8) return vec4(uPaper, .9);
  if (m < 1.5) {
    vec3 e = normalize(gaze() * p);
    float a = acos(clamp(e.z, -1., 1.)), w = atan(e.y, e.x);
    float wide = .22 + .03 * sin(uTime * 1.1);
    vec3 iris = mix(uSea, uPale, smoothstep(.62, .3, a) * (.6 + .25 * sin(w * 24.) * sin(w * 11. + 1.)));
    vec3 c = mix(iris, uDeep, smoothstep(.6, .66, a));
    c += uSea * .5 * smoothstep(.02, 0., abs(a - .8)); // rings of glass further in
    return vec4(mix(uDark, c, smoothstep(wide, wide + .025, a)), 1.6);
  }
  vec3 q = m < 2.5 ? inPane(p, 0) : m < 3.5 ? inPane(p, 1) : inPane(p, 2);
  vec3 c = uPaper;
  if (q.z > 0.) {
    vec2 s = q.xy;
    c = mix(c, uPale, step(.24, s.y));
    float dots = min(min(length(s - vec2(-.48, .3)), length(s - vec2(-.4, .3))), length(s - vec2(-.32, .3)));
    c = mix(uSea, c, smoothstep(.018, .026, dots));
    float row = fract((s.y + .3) * 8.), line = floor((s.y + .3) * 8.);
    float ink = step(.3, row) * step(row, .68) * step(s.y, .2) * step(-.28, s.y) * step(-.48, s.x) * step(s.x, .1 + .3 * sin(line * 2.4 + m));
    c = mix(c, mix(uSea, uPale, .45), ink * .8);
  }
  return vec4(c, .5);
}`;

const TOUCH = `
uniform float uPress;
mat3 hold() { return rotX(-.55 + uPointer.y * .22) * rotY(.14 - uPointer.x * .35) * rotZ(-.38 + uTurn * .5); }
vec3 slide() { return vec3(.12 * sin(uTime * .9), .1 * cos(uTime * .7), 0.); }
vec3 inMouse(vec3 p) { return hold() * (p * 1.08 - vec3(.45, -.16, 0.) - slide()); }
vec3 inPointer(vec3 p) {
  vec3 q = p - vec3(-.8, .62, .55) - slide() * 1.8 + vec3(0., .0, .22 * uPress);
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
    return vec4(mix(uPaper, mix(uPaper, uSea, .75), left * uPress), .8);
  }
  if (m < 2.5) return vec4(uSea * (.85 + .15 * sin(atan(inMouse(p).z - .38, inMouse(p).y - .52) * 26. + uTime)), 1.);
  return vec4(abs(inPointer(p).z) > .125 ? uSea : mix(uSea, uPaper, .75), 1.);
}`;

const TYPE = `
uniform sampler2D uWords;
uniform vec3 uKeys; // how far each of the small ones is down
uniform float uWide;
mat3 hold() { return rotX(-.78 + uPointer.y * .2) * rotY(.12 - uPointer.x * .3) * rotZ(-.26 + uTurn * .35); }
float cap(vec3 q, vec2 half_, float down) {
  q.z += down * .16;
  float slope = .1 * (q.z + .22); // narrower at the top
  float top = .03 * (1. - min(dot(q.xy / half_, q.xy / half_), 1.)); // and hollow, for a finger
  return (box(q + vec3(0., 0., top * step(0., q.z)), vec3(half_ - max(slope, 0.), .24), .1)) * .85;
}
vec2 map(vec3 p) {
  vec3 q = hold() * p * 1.32;
  vec2 d = vec2(box(q + vec3(0., 0., .44), vec3(1.62, 1.12, .13), .12), 5.);
  d = nearer(d, vec2(cap(q - vec3(-.99, .48, 0.), vec2(.45, .43), uKeys.x), 1.));
  d = nearer(d, vec2(cap(q - vec3(0., .48, 0.), vec2(.45, .43), uKeys.y), 2.));
  d = nearer(d, vec2(cap(q - vec3(.99, .48, 0.), vec2(.45, .43), uKeys.z), 3.));
  return nearer(d, vec2(cap(q - vec3(0., -.48, 0.), vec2(1.44, .43), uWide), 4.));
}
vec4 paint(vec3 p, float m, vec3 n) {
  if (m > 4.5) return vec4(mix(uDark, uPale, .16), .7);
  vec3 q = hold() * p * 1.32, up = hold() * n;
  bool wide = m > 3.5;
  float down = m < 1.5 ? uKeys.x : m < 2.5 ? uKeys.y : m < 3.5 ? uKeys.z : uWide;
  vec3 c = wide ? uSea : mix(uPaper, uPale, down * .6);
  // The words lie in the texture as the keys do on the board: 3 across, 2 down.
  vec2 w = vec2((q.x + 1.485) / 2.97, (q.y + .96) / 1.92);
  float ink = texture2D(uWords, w).a * smoothstep(.6, .9, up.z);
  return vec4(mix(c, wide ? uPaper : uDark, ink), .7);
}`;

/** What is printed on the keys, white on nothing: only its alpha is used. */
function words(gl: WebGLRenderingContext, keys: readonly string[]) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1024, height: 662 });
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  keys.forEach((key, i) => {
    const wide = i === 3;
    ctx.font = `600 ${wide ? 84 : 92}px "Inter Variable", sans-serif`;
    ctx.fillText(key, wide ? 512 : 171 + i * 341, wide ? 500 : 168, wide ? 900 : 260);
  });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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
export async function cards(all: readonly Card[], keys: readonly string[]): Promise<false | (() => void)[]> {
  const hidden = document.createElement("canvas");
  const gl = context(hidden);
  if (!gl) return false;
  await document.fonts.load('600 92px "Inter Variable"', keys.join("")).catch(() => {});
  words(gl, keys);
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
    let time = 2;
    const paint = () => {
      const { width, height } = canvas;
      if (!width || gl.isContextLost()) return;
      if (hidden.width < width || hidden.height < height) {
        hidden.width = Math.max(hidden.width, width);
        hidden.height = Math.max(hidden.height, height);
      }
      draw(width, height, {
        ...shared,
        uTime: time,
        uTurn: state.turn,
        uPointer: [pointer.x, pointer.y],
        ...(art === "touch" && { uPress: tap(time, 2.4, 0.4) }),
        ...(art === "type" && { uKeys: [0, 0.5, 1].map((from) => tap(time, 3.2, from + 0.3)), uWide: tap(time, 3.2, 2.1) }),
      });
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(hidden, 0, hidden.height - height, width, height, 0, 0, width, height);
    };
    const wake = whileAwake(root, (seconds, speed) => {
      time += seconds * speed;
      const ease = 1 - Math.exp(-seconds * 6);
      pointer.x += (pointer.toX - pointer.x) * ease;
      pointer.y += (pointer.toY - pointer.y) * ease;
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
    root.classList.add("live");
    paint();
    wakers.push(wake);
  }
  return wakers;
}
