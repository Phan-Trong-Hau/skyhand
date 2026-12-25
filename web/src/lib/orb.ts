import type { AppState } from "./store";

export type OrbMode =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "acting"
  | "waiting"
  | "error";

const ACTING_MS = 1400;
const SPEAKING_MS = 400; // bridges the gaps between words

/** `heardAt` is when the model was last audible; times are Date.now(). */
export function orbMode(state: AppState, heardAt: number, now: number): OrbMode {
  const { phase, status, confirm, actions } = state;
  if (phase === "idle") return "idle";
  if (phase === "ended") return status === "error" ? "error" : "idle";
  if (phase === "starting" || status !== "connected") return "connecting";
  if (confirm) return "waiting";
  if (now - (actions.at(-1)?.at ?? -Infinity) < ACTING_MS) return "acting";
  return now - heardAt < SPEAKING_MS ? "speaking" : "listening";
}

type Rgb = [number, number, number];
type Palette = [deep: Rgb, mid: Rgb, light: Rgb];

const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const palette = (colors: string) => colors.split(" ").map(rgb) as Palette;

/** The same as --orb-* in docs/design/tokens.css. */
export const ORB_COLORS: Record<OrbMode, string> = {
  idle: "#6b6154 #a89c8b #ede4d5",
  connecting: "#8a5a48 #d3a08a #fbe6d8",
  listening: "#9c2410 #d8432a #ffc3a3",
  speaking: "#26211d #6d6054 #f3e2c8",
  acting: "#a85c00 #eba417 #ffe7a6",
  waiting: "#a85c00 #eba417 #ffe7a6",
  error: "#4a0410 #9d0a22 #ee9a9a",
};
const PALETTES = Object.fromEntries(
  Object.entries(ORB_COLORS).map(([mode, colors]) => [mode, palette(colors)]),
) as Record<OrbMode, Palette>;

/** What the canvas shows now; each step moves it towards the mode. */
export class OrbPainter {
  private palette: Palette = structuredClone(PALETTES.idle);
  private energy = 0;
  private time = 0;

  /** Move on by `dt` seconds. */
  step(mode: OrbMode, level: number, dt: number): void {
    this.time += dt;
    this.blend(mode, 1 - Math.exp(-dt * 7));
    const target = Math.min(1, level * 5);
    this.energy += (target - this.energy) * (1 - Math.exp(-dt * (target > this.energy ? 24 : 6)));
  }

  /** Go straight to the mode's resting look, for reduced motion. */
  settle(mode: OrbMode): void {
    this.time = 0;
    this.energy = 0;
    this.blend(mode, 1);
  }

  private blend(mode: OrbMode, amount: number): void {
    PALETTES[mode].forEach((target, i) =>
      target.forEach((value, c) => {
        this.palette[i]![c]! += (value - this.palette[i]![c]!) * amount;
      }),
    );
  }

  draw(ctx: CanvasRenderingContext2D, size: number): void {
    const { energy, time } = this;
    const [deep, mid, light] = this.palette;
    const c = size / 2;
    const r = size * 0.27 * (1 + energy * 0.1 + Math.sin(time * 1.3) * 0.008);
    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = radial(ctx, c, c, r * 0.7, r * 1.8, [
      [0, rgba(mid, 0.3 + energy * 0.25)],
      [0.45, rgba(mid, 0.1 + energy * 0.1)],
      [1, rgba(mid, 0)],
    ]);
    ctx.fillRect(0, 0, size, size);

    for (const [i, alpha] of [0.07, 0.12].entries()) {
      this.outline(ctx, c, r * (1.2 - i * 0.1 + energy * 0.12), 1.8, i * 2.1);
      ctx.fillStyle = rgba(mid, alpha);
      ctx.fill();
    }

    this.outline(ctx, c, r, 1, 4);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = radial(ctx, c - r * 0.32, c - r * 0.42, 0, r * 1.75, [
      [0, rgba(light, 1)],
      [0.42, rgba(mid, 1)],
      [1, rgba(deep, 1)],
    ]);
    ctx.fillRect(0, 0, size, size);

    // Light drifting inside the glass.
    ctx.globalCompositeOperation = "soft-light";
    for (let i = 0; i < 3; i++) {
      const angle = time * (0.35 + i * 0.13) + i * 2.1;
      const x = c + Math.cos(angle) * r * 0.5;
      const y = c + Math.sin(angle * 1.2) * r * 0.45;
      ctx.fillStyle = radial(ctx, x, y, 0, r * 1.05, [
        [0, i === 1 ? rgba(deep, 0.9) : `rgba(255,255,255,${0.75 + energy * 0.25})`],
        [0.5, i === 1 ? rgba(deep, 0.3) : `rgba(255,255,255,${0.24 + energy * 0.1})`],
        [1, i === 1 ? rgba(deep, 0) : "rgba(255,255,255,0)"],
      ]);
      ctx.fillRect(0, 0, size, size);
    }

    // Bounce light from below, then the highlight.
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = radial(ctx, c, c - r * 0.35, r * 0.95, r * 1.42, [
      [0, rgba(light, 0)],
      [1, rgba(light, 0.75)],
    ]);
    ctx.fillRect(0, 0, size, size);
    ctx.translate(c - r * 0.22, c - r * 0.56);
    ctx.rotate(-0.35);
    ctx.scale(1, 0.48);
    ctx.fillStyle = radial(ctx, 0, 0, 0, r * 0.52, [
      [0, "rgba(255,255,255,.72)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }

  /** Trace the blob: a circle with three slow waves on it. */
  private outline(ctx: CanvasRenderingContext2D, c: number, r: number, wobble: number, phase: number) {
    const amount = (0.012 + this.energy * 0.07) * wobble;
    const t = this.time + phase;
    ctx.beginPath();
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const wave =
        Math.sin(a * 2 + t * 0.9) * 0.5 +
        Math.sin(a * 3 - t * 1.4) * 0.35 +
        Math.sin(a * 5 + t * 2.1) * 0.15;
      const radius = r * (1 + amount * wave);
      ctx.lineTo(c + Math.cos(a) * radius, c + Math.sin(a) * radius);
    }
    ctx.closePath();
  }
}

function radial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  from: number,
  to: number,
  stops: [number, string][],
): CanvasGradient {
  const gradient = ctx.createRadialGradient(x, y, from, x, y, to);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

function rgba([r, g, b]: Rgb, alpha: number): string {
  return `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
}
