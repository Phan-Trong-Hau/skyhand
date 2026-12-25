/**
 * The laptop that the demo's desktop is on: a lid seen from the front, and its deck in perspective, as SVG.
 * Runs at build time only; css/try.css has its materials.
 */
type Point = readonly [x: number, y: number];

/** The deck is this much wider at the front than at the hinge, and this high on the page. The lid is 1000 wide. */
const FRONT = 1.07;
const HEIGHT = 150;
const HINGE = 9;
const LIP = 13;

/** From the deck, `u` across from its middle and `t` from the hinge to the front, both 0 to 1, to the page. */
function project(u: number, t: number): Point {
  const scale = 1 / (1 - t * (1 - 1 / FRONT));
  return [u * 1000 * scale, HINGE + (HEIGHT * (scale - 1)) / (FRONT - 1)];
}
const at = (u: number, t: number) => project(u, t).map((v) => +v.toFixed(1)).join(" ");
const quad = (u: number, t: number, w: number, d: number) =>
  `M${at(u, t)}L${at(u + w, t)}L${at(u + w, t + d)}L${at(u, t + d)}z`;

/** The keys of each row in widths of one; a name is for a key that the demo presses. */
const ROWS: { depth: number; keys: (number | [name: string, width: number])[] }[] = [
  { depth: 0.6, keys: [...Array<number>(14).fill(1), ["delete", 1]] },
  { depth: 1, keys: [...Array<number>(13).fill(1), 2] },
  { depth: 1, keys: [1.5, ...Array<number>(12).fill(1), 1.5] },
  { depth: 1, keys: [1.8, 1, ["s", 1], ...Array<number>(9).fill(1), ["enter", 2.2]] },
  { depth: 1, keys: [2.3, 1, 1, 1, ["v", 1], ...Array<number>(6).fill(1), 2.7] },
  { depth: 1, keys: [["ctrl", 1.3], 1.1, 1.1, 1.3, 5.4, 1.3, 1.1, 1.2, 1.2] },
];
const BOARD = { left: -0.43, top: 0.1, width: 0.86, depth: 0.5 };

function keyboard() {
  const unit = BOARD.width / 15;
  const deep = BOARD.depth / ROWS.reduce((sum, { depth }) => sum + depth, 0);
  const named: Record<string, string> = {};
  let all = "";
  let t = BOARD.top;
  for (const { depth, keys } of ROWS) {
    let u = BOARD.left;
    for (const key of keys) {
      const [name, width] = typeof key === "number" ? ["", key] : key;
      const d = quad(u + unit * 0.09, t + deep * 0.13, unit * (width - 0.18), deep * (depth - 0.26));
      all += d;
      if (name) named[name] = d;
      u += unit * width;
    }
    t += deep * depth;
  }
  return { all, named };
}

/** `screen` is what is on it. */
export function laptop(screen: string): string {
  const { all, named } = keyboard();
  const half = (1000 * FRONT) / 2;
  const front = project(0.5, 1)[1];
  const r = 16;
  const top = `M${at(-0.5, 0)}L${at(0.5, 0)}L${at(0.5, 0.94)}Q${half} ${front} ${half - r} ${front}L${r - half} ${front}Q${-half} ${front} ${at(-0.5, 0.94)}z`;
  const [side, sideTop] = project(0.5, 0.94);
  const lip = `M${-side} ${sideTop}Q${-half} ${front} ${r - half} ${front}L${half - r} ${front}Q${half} ${front} ${side} ${sideTop}L${half - 1} ${front + 3}Q${half - 6} ${front + LIP} ${half - 40} ${front + LIP}L${40 - half} ${front + LIP}Q${6 - half} ${front + LIP} ${1 - half} ${front + 3}z`;
  const keys = JSON.stringify(named).replaceAll('"', "&quot;");
  return `<div class="laptop">
                <div class="lid"><i class="camera"></i><div class="sim-screen">${screen}</div></div>
                <svg viewBox="${-half - 2} 0 ${2 * half + 4} ${front + LIP + 1}" class="base" aria-hidden="true" data-keys="${keys}">
                  <defs>
                    <linearGradient id="deck-top" x1="0" y1="0" x2="0" y2="1"><stop class="metal-far" /><stop offset="1" class="metal-near" /></linearGradient>
                    <linearGradient id="deck-lip" x1="0" y1="0" x2="0" y2="1"><stop class="metal-edge" /><stop offset=".3" class="metal-near" /><stop offset="1" class="metal-under" /></linearGradient>
                  </defs>
                  <path d="M-500 0H500V${HINGE}H-500z" class="hinge" /><path d="M-405 1H405V${HINGE - 2}H-405z" class="barrel" />
                  <path d="${top}" fill="url(#deck-top)" /><path d="${lip}" fill="url(#deck-lip)" />
                  <path d="M${-half + r} ${front}H${half - r}" class="shine" />
                  <path d="M-88 ${front}H88Q84 ${front + 7} 74 ${front + 7}H-74Q-84 ${front + 7} -88 ${front}z" class="notch" />
                  <path d="${quad(BOARD.left, BOARD.top, BOARD.width, BOARD.depth)}" class="tray" />
                  <path d="${all}" class="caps" /><path d="" class="pressed" />
                  <path d="${quad(-0.17, 0.66, 0.34, 0.27)}" class="pad" />
                </svg>
              </div>`;
}
