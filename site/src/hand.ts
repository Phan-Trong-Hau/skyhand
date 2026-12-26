/**
 * The page's motif: a hand drawn as five streams of fine lines, the way a gesture would look if
 * it left a trail in water. Still SVG, behind two of the scenes.
 */
export type Point = readonly [x: number, y: number];
export type Curve = readonly [Point, Point, Point, Point];

/** A curve for each finger in a box of 1 by 1, the thumb first and the index second. */
export interface Hand {
  fingers: readonly Curve[];
  /** Half the thickness of a stream at its widest. */
  spread: number;
}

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
