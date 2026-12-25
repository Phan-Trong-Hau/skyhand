/**
 * The hero: the logo as a thing. A lacquered brush stroke stands around a pearl on a calm sea.
 * As the page scrolls the ring lies down on the water. All of it is one fragment shader.
 */
import { colors, context, painter, whileAwake } from "./painter";

/** What the page's timeline moves: how much of the stroke is drawn, and how far the hero has scrolled. */
export interface HeroState {
  drawn: number;
  scroll: number;
}

const SHADER = `
precision highp float;
uniform vec2 uSize, uCenter, uPointer;
uniform float uUnit, uTime, uDrawn, uScroll, uNight, uMist;
uniform vec3 uTop, uHaze, uDeep, uSea, uInk, uShine, uPearl, uPearlDeep;

const float TAU = 6.2831853;
const float START = .42;   // where the brush comes down, to the right
const float LENGTH = 5.46; // and how far round it goes
const float WATER = -1.04;

mat3 lie;      // turns the world into the ring's own frame
vec3 middle;   // of the ring and the pearl

/** The stroke: a flat bead of hairs, ragged where the brush comes down, thinning to a tail. */
float stroke(vec3 p) {
  float r = length(p.xy);
  // Hairs start and lift at different places.
  float hair = sin(r * 41.) * .5 + sin(r * 77. + 1.3) * .35 + sin(r * 133.) * .15;
  float along = mod(START + hair * .055 - atan(p.y, p.x), TAU);
  float end = LENGTH * uDrawn;
  if (along > end) along = along - end < TAU - along ? end : 0.;
  float angle = START + hair * .055 - along;
  vec2 out_ = vec2(cos(angle), sin(angle));
  vec2 v = p.xy - out_;
  float left = end - along;
  float width = mix(.235, .15, along / LENGTH) * (.12 + .88 * smoothstep(-.05, 1.5, left)) + .012;
  float ridge = 1. + hair * (.1 + .16 * smoothstep(1.2, 0., along) + .2 * smoothstep(1.6, .2, left));
  vec3 size = vec3(width, (width * .42 + .012) * ridge, .035);
  vec3 q = vec3(dot(v, out_), p.z, dot(v, vec2(-out_.y, out_.x)));
  float a = length(q / size), b = length(q / (size * size));
  return a * (a - 1.) / b;
}

/** Distance along the ray, and how much of the pixel it covers. */
vec2 hitStroke(vec3 ro, vec3 rd, float pixel, float steps) {
  if (uDrawn < .004) return vec2(-1., 0.);
  vec3 o = lie * (ro - middle), d = lie * rd;
  float b = dot(o, d), c = dot(o, o) - 1.64, h = b * b - c;
  if (h < 0.) return vec2(-1., 0.);
  h = sqrt(h);
  float t = max(-b - h, 0.), far = -b + h, best = 1e3, at = t;
  // Thin and flat: between the planes that hold it, if the ray crosses them.
  float s1 = (-.16 - o.z) / d.z, s2 = (.16 - o.z) / d.z;
  t = max(t, min(s1, s2));
  far = min(far, max(s1, s2));
  for (float i = 0.; i < 64.; i++) {
    if (i >= steps || t > far) break;
    float e = stroke(o + d * t);
    if (e < best) { best = e; at = t; }
    if (e < .0015) break;
    t += max(e * .66, .004);
  }
  return vec2(at, 1. - smoothstep(0., pixel * 1.4, best - .0015));
}

vec2 hitPearl(vec3 ro, vec3 rd, float pixel) {
  vec3 o = ro - middle;
  float b = dot(o, rd), near = sqrt(max(dot(o, o) - b * b, 0.));
  float R = .36;
  if (b > 0.) return vec2(-1., 0.);
  return vec2(-b - sqrt(max(R * R - near * near, 0.)), 1. - smoothstep(R - pixel, R + pixel, near));
}

const vec3 SUN = vec3(-.48, .62, .62);

vec3 sky(vec3 d) {
  float up = max(d.y, 0.);
  vec3 c = mix(uHaze, uTop, smoothstep(0., .5, up));
  // A soft window of light, for the lacquer and the water to pick up.
  float sun = max(dot(d, normalize(SUN)), 0.);
  c += uShine * (pow(sun, 7.) * .3 + pow(sun, 60.) * .5) * mix(1., .75, uNight);
  return c;
}

vec3 lacquer(vec3 p, vec3 rd) {
  vec3 q = lie * (p - middle);
  vec2 e = vec2(.004, 0.);
  vec3 n = normalize(vec3(
    stroke(q + e.xyy) - stroke(q - e.xyy), stroke(q + e.yxy) - stroke(q - e.yxy), stroke(q + e.yyx) - stroke(q - e.yyx)));
  // Bristles: fine grooves that follow the stroke and part towards its ends.
  float r = length(q.xy), a = atan(q.y, q.x), along = mod(START - a, TAU);
  float g = sin(r * 92. + sin(a * 2.) * 1.6) + .6 * sin(r * 171. - a * 1.7) + .4 * sin(r * 260. + a * 3.);
  float dry = .35 + .65 * smoothstep(LENGTH * .45, LENGTH, along) + .4 * smoothstep(.5, 0., along);
  n = normalize(n + vec3(normalize(q.xy + 1e-5) * g * .13 * dry, 0.));
  n = n * lie; // back into the world
  vec3 l = normalize(SUN);
  float facing = max(dot(n, -rd), 0.), rim = pow(1. - facing, 4.);
  float light = max(dot(n, l), 0.);
  vec3 body = mix(uInk, uSea, .04 + .1 * light + .22 * rim);
  vec3 c = body * (.45 + .75 * light + .25 * max(n.y, 0.));
  c += sky(reflect(rd, n)) * (.05 + .6 * rim);
  c += uShine * pow(max(dot(reflect(rd, n), l), 0.), 46.) * .75;
  // Light from the pearl on the inside of the ring.
  c += uSea * .22 * max(dot(n, normalize(middle - p)), 0.);
  return c;
}

vec3 pearl(vec3 p, vec3 rd) {
  vec3 n = normalize(p - middle), l = normalize(SUN);
  float facing = max(dot(n, -rd), 0.), light = dot(n, l) * .5 + .5;
  vec3 c = mix(uPearlDeep, uPearl, smoothstep(.05, .8, light));
  c = mix(c, mix(uPearl, uShine, .62), smoothstep(.66, 1.02, light));
  float band = sin(n.x * 3. + n.y * 5. + sin(n.z * 4. + uTime * .5) * 1.4) * .5 + .5;
  c += uPearl * band * .1;
  c = mix(c, sky(reflect(rd, n)), .1 + .62 * pow(1. - facing, 3.));
  c += uShine * (pow(max(dot(reflect(rd, n), l), 0.), 90.) * .9);
  c += uSea * .22 * smoothstep(-.2, -1., n.y);
  return c;
}

/** The sky and the things in it, along a ray that does not meet the water. */
vec3 scene(vec3 ro, vec3 rd, float pixel, float steps) {
  vec3 c = sky(rd);
  vec2 s = hitStroke(ro, rd, pixel, steps), o = hitPearl(ro, rd, pixel);
  bool strokeFirst = s.x < o.x;
  if (strokeFirst && o.y > 0.) c = mix(c, pearl(ro + rd * o.x, rd), o.y);
  if (s.y > 0.) c = mix(c, lacquer(ro + rd * s.x, rd), s.y);
  if (!strokeFirst && o.y > 0.) c = mix(c, pearl(ro + rd * o.x, rd), o.y);
  return c;
}

/** The slope of the sea: a swell, wind waves, and rings around what stands in it. */
vec2 slope(vec2 p, float far) {
  vec2 s = vec2(0.);
  float f = 1.1, a = .034, t = uTime;
  vec2 dir = normalize(vec2(.8, .6));
  vec2 q = p;
  for (int i = 0; i < 6; i++) {
    float w = dot(q, dir) * f + t * (.55 + f * .13);
    s += dir * cos(w) * a;
    q += dir.yx * sin(w) * .22 / f;
    dir = mat2(.42, .9075, -.9075, .42) * dir;
    f *= 1.72;
    a *= .86;
  }
  vec2 v = p - middle.xz;
  float d = length(v) + 1e-3;
  s += v / d * sin(d * 13. - t * 2.6) * .045 * exp(-d * .85) * uDrawn;
  return s / (1. + far * .16);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uUnit;
  float turn = uPointer.x * .16, rise = uScroll * 1.5 + uPointer.y * .14;
  mat3 around = mat3(cos(turn), 0., -sin(turn), 0., 1., 0., sin(turn), 0., cos(turn));
  vec3 ro = around * vec3(0., .3 + rise, 6.4);
  vec3 rd = normalize(around * vec3(p, 0.) + vec3(0., rise * .12, 0.) - ro);

  float down = smoothstep(.05, .85, uScroll);
  float x = -1.44 * down - .1, y = .3 + sin(uTime * .32) * .07 - uPointer.x * .2 - uScroll * .5;
  mat3 tip = mat3(1., 0., 0., 0., cos(x), sin(x), 0., -sin(x), cos(x));
  mat3 yaw = mat3(cos(y), 0., -sin(y), 0., 1., 0., sin(y), 0., cos(y));
  lie = tip * yaw;
  middle = vec3(0., mix(0., WATER + .12, down) + sin(uTime * .7) * .018, 0.);

  float pixel = 6.4 / (uUnit * 6.4);
  float t = rd.y < -1e-4 ? (WATER - ro.y) / rd.y : 1e5;
  vec3 above = sky(rd);
  vec3 c = above;
  vec2 s = hitStroke(ro, rd, pixel, 56.), o = hitPearl(ro, rd, pixel);

  if (t < 1e4) {
    vec3 w = ro + rd * t;
    vec2 g = slope(w.xz, t);
    vec3 n = normalize(vec3(-g.x, 1., -g.y));
    vec3 r = reflect(rd, n);
    r.y = abs(r.y);
    float fresnel = .03 + .97 * pow(1. - max(dot(n, -rd), 0.), 4.);
    vec3 seen = scene(w, r, pixel * 3., 26.);
    float near = smoothstep(26., 3., t);
    vec3 body = mix(uHaze, uDeep, near);
    body += (uTop - uDeep) * max(g.x + g.y, 0.) * near;
    c = mix(body, seen, clamp(fresnel * 1.05 + .2, 0., 1.));
    // Glitter, where the waves tip the light over.
    float spark = pow(max(dot(r, normalize(vec3(-.3, .3, -1.))), 0.), 180.);
    c += uShine * spark * .5;
    c = mix(c, above, smoothstep(9., 60., t));
  }
  // The stroke and the pearl, down to where they enter the water.
  bool strokeFirst = s.x < o.x;
  if (strokeFirst && o.y > 0. && o.x < t) c = mix(c, pearl(ro + rd * o.x, rd), o.y);
  if (s.y > 0. && s.x < t) c = mix(c, lacquer(ro + rd * s.x, rd), s.y);
  if (!strokeFirst && o.y > 0. && o.x < t) c = mix(c, pearl(ro + rd * o.x, rd), o.y);

  // Morning mist on the side of the text.
  float side = uMist * smoothstep(.66, .2, gl_FragCoord.x / uSize.x);
  c = mix(c, mix(uHaze, uTop, .55), side * .82);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200.;
  gl_FragColor = vec4(c, 1.);
}`;

const MAX_PIXELS = 1.5e6;
const NAMES = ["canvas", "canvas-glow", "canvas-tint", "graphite", "navy", "sea", "paper", "primary"] as const;

/** Where the ring stands and how large it is, in CSS pixels from the lower left. */
export function layout(width: number, height: number) {
  const wide = width >= 1024;
  const unit = wide ? Math.min(width * 0.178, height * 0.31) : Math.min(width * 0.33, height * 0.15);
  return { wide, unit, x: width * (wide ? 0.765 : 0.5), y: wide ? height * 0.44 : unit * 1.42 };
}

/** Draws into the canvas until the page is left. Resolves to what wakes it, or null if it cannot. */
export async function hero(canvas: HTMLCanvasElement, state: HeroState): Promise<((ms?: number) => void) | null> {
  const gl = context(canvas);
  if (!gl) return null;
  const draw = await painter(gl, SHADER);
  const dark = matchMedia("(prefers-color-scheme: dark)");
  let palette = colors(canvas.parentElement!, NAMES);
  let scale = 1;
  let quality = 1;
  let slow = 0;
  let time = 0;
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };

  const paint = () => {
    const night = dark.matches;
    const at = layout(canvas.clientWidth, canvas.clientHeight);
    const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
    draw(canvas.width, canvas.height, {
      uCenter: [at.x * scale, at.y * scale],
      uUnit: at.unit * scale,
      uPointer: [pointer.x, pointer.y],
      uTime: time,
      uDrawn: state.drawn,
      uScroll: state.scroll,
      uNight: night ? 1 : 0,
      uMist: at.wide ? 1 : 0,
      uTop: night ? palette.canvas : palette["canvas-glow"],
      uHaze: palette["canvas-tint"],
      uDeep: mix(palette.canvas, palette.graphite, night ? 0.4 : 0.22),
      uSea: palette.sea,
      uInk: night ? mix(palette.graphite, palette.paper, 0.3) : palette.graphite,
      uPearl: night ? mix(palette.primary, palette.sea, 0.25) : palette.sea,
      uPearlDeep: night ? mix(palette.sea, palette.navy, 0.3) : mix(palette.navy, palette.sea, 0.55),
      uShine: palette.paper,
    });
  };
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const fine = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
    scale = fine * quality;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    paint();
  };
  const wake = whileAwake(canvas, (seconds, speed, took) => {
    time += seconds * speed;
    const ease = 1 - Math.exp(-seconds * 3.5);
    pointer.x += (pointer.toX - pointer.x) * ease;
    pointer.y += (pointer.toY - pointer.y) * ease;
    // Fewer pixels if this computer cannot keep up.
    slow = took > 24 && took < 200 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 12 && quality > 0.5) {
      quality *= 0.8;
      slow = 0;
      fit();
    } else paint();
  });

  new ResizeObserver(fit).observe(canvas);
  dark.addEventListener("change", () => {
    palette = colors(canvas.parentElement!, NAMES);
    paint();
  });
  canvas.addEventListener("webglcontextlost", () => canvas.classList.remove("live")); // the picture is behind it
  canvas.parentElement!.addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
    if (pointerType !== "mouse") return;
    pointer.toX = (clientX / innerWidth) * 2 - 1;
    pointer.toY = 1 - (clientY / innerHeight) * 2;
    wake();
  });
  return wake;
}
