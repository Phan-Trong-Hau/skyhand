/**
 * The page's motif: a hand drawn as five streams of fine lines, the way a gesture
 * would look if it left a trail. Used live in the hero and as still SVG elsewhere.
 */
export type Point = readonly [x: number, y: number];
export type Curve = readonly [Point, Point, Point, Point];

/** A curve for each finger in a box of 1 by 1, the thumb first and the index second. */
export interface Hand {
  fingers: readonly Curve[];
  /** Half the thickness of a stream at its widest. */
  spread: number;
}

export const REACHING: Hand = {
  spread: 0.05,
  fingers: [
    [[-0.05, 1.02], [0.34, 0.74], [0.62, 1.04], [0.8, 0.7]],
    [[-0.05, 1.06], [0.36, 0.66], [0.72, 1.02], [0.83, 0.3]],
    [[-0.05, 1.1], [0.38, 0.72], [0.8, 1.06], [0.925, 0.38]],
    [[-0.05, 1.14], [0.4, 0.8], [0.84, 1.08], [0.985, 0.49]],
    [[-0.05, 1.18], [0.42, 0.88], [0.86, 1.1], [1.03, 0.62]],
  ],
};

/** The same hand on a tall screen, where it stays below the text. */
export const REACHING_TALL: Hand = {
  spread: 0.035,
  fingers: [
    [[-0.1, 1], [0.3, 0.84], [0.5, 0.99], [0.66, 0.8]],
    [[-0.1, 1.02], [0.34, 0.8], [0.72, 1], [0.8, 0.672]],
    [[-0.1, 1.04], [0.36, 0.83], [0.8, 1.02], [0.94, 0.68]],
    [[-0.1, 1.06], [0.4, 0.87], [0.86, 1.03], [1.04, 0.74]],
    [[-0.1, 1.08], [0.42, 0.92], [0.9, 1.05], [1.1, 0.82]],
  ],
};

const mix = ([a, b, c, d]: Curve, axis: 0 | 1, t: number): number => {
  const u = 1 - t;
  return u * u * u * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t * t * t * d[axis];
};

/**
 * A point on one line of a finger. `side` runs from -1 to 1 across the stream, `t` from the
 * wrist to the tip, where the lines meet. `phase` turns the stream, like silk in the wind.
 */
export function at(hand: Hand, finger: number, side: number, t: number, phase = 0): Point {
  const curve = hand.fingers[finger]!;
  const width = hand.spread * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) ** 0.8;
  const turn = Math.cos(side * 1.7 + t * 5.2 + finger * 0.9 + phase);
  return [mix(curve, 0, t) + width * turn * 0.35, mix(curve, 1, t) + width * turn];
}

/** The hand as SVG path data: one string for each finger. */
export function paths(hand: Hand, lines: number, width: number, height: number): string[] {
  const steps = 14;
  return hand.fingers.map((_, finger) => {
    let d = "";
    for (let line = 0; line < lines; line++) {
      const side = (line / (lines - 1)) * 2 - 1;
      const points = Array.from({ length: steps + 1 }, (_, i) => {
        const [x, y] = at(hand, finger, side, i / steps);
        return [Math.round(x * width), Math.round(y * height)] as const;
      });
      // Quadratic curves through the midpoints keep few points smooth.
      d += `M${points[0]!.join(" ")}`;
      for (let i = 1; i < steps; i++) {
        const [x, y] = points[i]!;
        const [nx, ny] = points[i + 1]!;
        d += `Q${x} ${y} ${Math.round((x + nx) / 2)} ${Math.round((y + ny) / 2)}`;
      }
      d += `L${points[steps]!.join(" ")}`;
    }
    return d;
  });
}
