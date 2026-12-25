/**
 * The pretend desktop of the site's demo: what is on it, where things are, and how it is drawn.
 * The page draws it large; the demo cuts the approval picture out of the same drawing.
 */
export type Lang = "vi" | "en";

export interface Desktop {
  app: "none" | "notes" | "browser";
  /** What the new note says; null before anything is typed. */
  note: string | null;
  saved: boolean;
  /** Whether the old note is selected, or gone. */
  old: "there" | "selected" | "deleted";
  query: string;
  results: boolean;
  /** Of the pretend mouse, 0 to 1000 across and down, as the real app counts. */
  cursor: Point;
}
export type Point = readonly [x: number, y: number];

export const EMPTY: Desktop = {
  app: "none",
  note: null,
  saved: false,
  old: "there",
  query: "",
  results: false,
  cursor: [720, 560],
};

/** What the model aims at. */
export const PLACES = {
  notes: [455, 938],
  browser: [545, 938],
  page: [620, 380],
  oldNote: [250, 372],
  search: [500, 345],
} as const satisfies Record<string, Point>;

export const WORDS = {
  vi: {
    notes: "Ghi chú",
    browser: "Trình duyệt",
    fresh: "Ghi chú mới",
    old: "Danh sách cũ",
    list: ["Danh sách cũ", "Mua sữa, trứng, bánh mì", "Trả sách thư viện"],
    empty: "Bắt đầu viết…",
    saved: "Đã lưu",
    ask: "Tìm trên web",
    results: [
      ["Phở bò Hà Nội nấu tại nhà", "Ninh xương 6 tiếng, nướng gừng và hành cho nước trong."],
      ["Nước dùng phở trong và ngọt", "Chần xương trước, hớt bọt, để lửa nhỏ."],
      ["Phở bò cho người bận", "Nồi áp suất, xong trong 90 phút."],
    ],
  },
  en: {
    notes: "Notes",
    browser: "Browser",
    fresh: "New note",
    old: "Old list",
    list: ["Old list", "Buy milk, eggs and bread", "Return the library books"],
    empty: "Start writing…",
    saved: "Saved",
    ask: "Search the web",
    results: [
      ["Hanoi beef pho at home", "Simmer the bones for 6 hours; char the ginger and onion."],
      ["A clear, sweet pho broth", "Blanch the bones first, skim, and keep the heat low."],
      ["Beef pho for busy people", "In a pressure cooker, ready in 90 minutes."],
    ],
  },
} as const;

export const WIDTH = 1280;
export const HEIGHT = 800;

export type Paints = Record<"paper" | "graphite" | "sea" | "navy", string> & { dark: boolean };

/** The logo's colours, from the design's tokens. */
export function paints(from: Element = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)").matches): Paints {
  const style = getComputedStyle(from);
  const read = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return { paper: read("paper"), graphite: read("graphite"), sea: read("sea"), navy: read("navy"), dark };
}

const mix = (a: string, b: string, percent: number) => `color-mix(in oklab, ${a} ${percent}%, ${b})`;

/** Hills of water under a rising ball, in the logo's colours; by night in the dark theme. */
function drawWallpaper(ctx: CanvasRenderingContext2D, { paper, graphite, sea, navy, dark }: Paints) {
  const night = mix(navy, graphite, 70);
  const down = (from: number, to: number, ...colors: string[]) => {
    const gradient = ctx.createLinearGradient(0, from, 0, to);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    return gradient;
  };
  ctx.globalAlpha = 1;
  ctx.fillStyle = dark ? down(0, 560, graphite, night, mix(sea, navy, 45)) : down(0, 560, mix(sea, paper, 34), mix(sea, paper, 12), paper);
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const [x, y, r] = [880, 330, 128];
  const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.4);
  glow.addColorStop(0, mix(dark ? sea : paper, "transparent", dark ? 55 : 90));
  glow.addColorStop(1, mix(dark ? sea : paper, "transparent", 1)); // not "transparent", which is black
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const ball = ctx.createRadialGradient(x - 44, y - 52, 8, x, y, r);
  const [light, middle, deep] = dark ? [mix(paper, sea, 72), mix(sea, paper, 82), mix(sea, navy, 52)] : [paper, mix(sea, paper, 52), sea];
  for (const [stop, color] of [[0, light], [0.5, middle], [1, deep]] as const) ball.addColorStop(stop, color!);
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();

  // Each hill: its height at the left, twice between, and at the right; then the colours of its crest and foot.
  const hills = dark
    ? [[470, 330, 560, 420, mix(sea, navy, 62), mix(sea, navy, 20)], [500, 640, 390, 520, mix(sea, navy, 42), navy], [640, 500, 700, 560, mix(sea, navy, 26), night], [690, 780, 590, 730, mix(sea, navy, 12), graphite]] as const
    : [[470, 330, 560, 420, mix(sea, paper, 22), mix(sea, paper, 46)], [500, 640, 390, 520, mix(sea, paper, 40), mix(sea, paper, 78)], [640, 500, 700, 560, mix(sea, paper, 74), mix(navy, sea, 28)], [690, 780, 590, 730, mix(navy, sea, 22), mix(navy, sea, 72)]] as const;
  for (const [a, b, c, d, crest, foot] of hills) {
    ctx.beginPath();
    ctx.moveTo(0, a);
    ctx.bezierCurveTo(WIDTH * 0.32, b, WIDTH * 0.62, c, WIDTH, d);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.fillStyle = down(Math.min(a, d) - 40, HEIGHT, crest, foot);
    ctx.fill();
  }
}

/** Draws it in a context scaled so that the desktop is WIDTH by HEIGHT. `press` is 1 as a button goes down. */
export function drawDesktop(ctx: CanvasRenderingContext2D, desktop: Desktop, lang: Lang, paint: Paints, press = 0) {
  const words = WORDS[lang];
  const { sea } = paint;
  // Of the windows: in the dark theme the two change places, and what is on them is a little lighter.
  const paper = paint.dark ? mix(paint.paper, paint.graphite, 9) : paint.paper;
  const graphite = paint.dark ? paint.paper : paint.graphite;
  const link = paint.dark ? mix(sea, paint.paper, 62) : sea;
  const fill = (color: string, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
  };
  const box = (x: number, y: number, w: number, h: number, r: number | number[] = 0) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const write = (text: string, x: number, y: number, size: number, weight = 400, align: CanvasTextAlign = "left") => {
    ctx.font = `${weight} ${size}px "Inter Variable", sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const at = ([x, y]: Point): Point => [(x / 1000) * WIDTH, (y / 1000) * HEIGHT];

  drawWallpaper(ctx, paint);

  fill(paint.graphite, 0.5);
  ctx.fillRect(0, 0, WIDTH, 34);
  fill(paint.paper);
  write("09:41", WIDTH / 2, 23, 15, 600, "center");

  const frame = (title: string) => {
    ctx.save();
    ctx.shadowColor = mix(paint.graphite, "transparent", paint.dark ? 80 : 40);
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 18;
    fill(paper);
    box(170, 90, 940, 590, 16);
    ctx.restore();
    fill(graphite, 0.07);
    box(170, 90, 940, 46, [16, 16, 0, 0]);
    fill(graphite);
    write(title, 640, 119, 16, 600, "center");
    fill(graphite, 0.25);
    for (const x of [1030, 1056, 1082]) box(x, 107, 12, 12, 6);
  };

  if (desktop.app === "notes") {
    frame(words.notes);
    fill(graphite, 0.045);
    box(170, 136, 280, 544, [0, 0, 0, 16]);
    const notes = desktop.old === "deleted" ? [words.fresh] : [words.fresh, words.old];
    const chosen = desktop.old === "selected" ? 1 : 0;
    notes.forEach((name, i) => {
      if (i === chosen) {
        fill(sea);
        box(184, 178 + i * 84, 252, 72, 12);
      }
      fill(i === chosen ? paint.paper : graphite);
      write(name, 204, 208 + i * 84, 18, 600);
      ctx.globalAlpha = 0.75;
      write(i ? words.list[1] : (desktop.note ?? words.empty), 204, 234 + i * 84, 15);
    });
    if (chosen === 1) {
      fill(graphite);
      write(words.list[0], 490, 210, 30, 600);
      words.list.slice(1).forEach((line, i) => write(`•  ${line}`, 490, 262 + i * 38, 20));
    } else {
      fill(graphite);
      write(words.fresh, 490, 210, 30, 600);
      fill(graphite, desktop.note === null ? 0.5 : 1);
      write(desktop.note ?? words.empty, 490, 262, 20);
      if (desktop.saved) {
        fill(link);
        write(`✓ ${words.saved}`, 1076, 208, 16, 600, "right");
      }
    }
  }

  if (desktop.app === "browser") {
    frame(words.browser);
    if (!desktop.results) {
      fill(graphite);
      write(words.ask, 640, 226, 34, 600, "center");
    }
    const y = desktop.results ? 160 : 246;
    fill(graphite, 0.07);
    box(340, y, 600, 60, 30);
    fill(graphite, desktop.query ? 1 : 0.5);
    write(desktop.query || words.ask, 370, y + 37, 20);
    if (desktop.results) {
      words.results.forEach(([title, text], i) => {
        fill(link);
        write(title, 340, 278 + i * 104, 22, 600);
        fill(graphite, 0.8);
        write(text, 340, 308 + i * 104, 17);
      });
    }
  }

  // The dock.
  fill(paper, 0.55);
  box(520, 706, 240, 80, 24);
  for (const [name, app] of [["notes", "notes"], ["browser", "browser"]] as const) {
    const [x, y] = at(PLACES[name]);
    fill(app === "notes" ? paint.paper : sea);
    box(x - 28, y - 28, 56, 56, 15);
    if (app === "notes") {
      fill(sea);
      for (const [i, w] of [30, 30, 18].entries()) box(x - 15, y - 13 + i * 11, w, 4, 2);
    } else {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = paint.paper;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, 7);
      ctx.moveTo(x - 15, y);
      ctx.lineTo(x + 15, y);
      ctx.moveTo(x + 7, y);
      ctx.ellipse(x, y, 7, 15, 0, 0, 7);
      ctx.stroke();
    }
    if (desktop.app === app) {
      fill(graphite);
      box(x - 3, y + 34, 6, 6, 3);
    }
  }

  const [x, y] = at(desktop.cursor);
  if (press > 0) {
    ctx.globalAlpha = 1 - press;
    ctx.strokeStyle = sea;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, 8 + press * 34, 0, 7);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.9, 1.9);
  ctx.beginPath();
  for (const [px, py] of [[0, 0], [5.6, 16.4], [8.6, 9.8], [15.2, 6.8]] as const) ctx.lineTo(px, py);
  ctx.closePath();
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = paint.paper;
  ctx.stroke();
  ctx.fillStyle = paint.graphite;
  ctx.fill();
  ctx.restore();
}
