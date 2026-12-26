/**
 * The pretend desktop of the site's demo: what is on it, where things are, and how it is drawn.
 * The app's window stands on its left, so everything that the pointer goes to is on the right.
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
  /** How far the browser's page is scrolled down. */
  scroll: number;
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
  scroll: 0,
  cursor: [720, 560],
};

/** What the model aims at. */
export const PLACES = {
  notes: [962, 280],
  browser: [962, 385],
  page: [760, 480],
  oldNote: [470, 325],
  search: [640, 283],
  list: [660, 560],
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
    articles: [
      ["Đi bộ buổi sáng", "Hai mươi phút là đủ để tỉnh táo cả ngày."],
      ["Trồng rau thơm bên cửa sổ", "Húng quế và ngò gai chỉ cần nắng và ít nước."],
      ["Ngủ ngon hơn", "Tắt màn hình một giờ trước khi đi ngủ."],
      ["Pha cà phê phin", "Nén nhẹ tay, đợi nở rồi mới rót đầy."],
      ["Chăm xe đạp", "Lau xích mỗi tháng, bơm lốp mỗi tuần."],
      ["Đọc sách mỗi ngày", "Mười trang mỗi tối, một năm được hơn mười cuốn."],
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
    articles: [
      ["A walk in the morning", "Twenty minutes are enough to wake up for the day."],
      ["Herbs on the window sill", "Basil and mint ask for sun and a little water."],
      ["Better sleep", "Turn the screens off an hour before bed."],
      ["Coffee from a phin", "Press it lightly, let it bloom, then fill it up."],
      ["Looking after a bicycle", "Wipe the chain monthly, pump the tyres weekly."],
      ["Reading every day", "Ten pages a night are over ten books a year."],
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

const DOCK = ["files", "notes", "browser", "terminal", "photos", "settings"] as const;
type AppIcon = (typeof DOCK)[number];

/** An app's icon, `size` wide, about its middle. Drawn on a grid of 64. */
function drawAppIcon(ctx: CanvasRenderingContext2D, app: AppIcon, x: number, y: number, size: number, { paper, graphite, sea, navy }: Paints) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 64, size / 64);
  ctx.globalAlpha = 1;
  ctx.lineCap = ctx.lineJoin = "round";
  const down = (top: string, bottom: string, from = 0, to = 64) => {
    const gradient = ctx.createLinearGradient(0, from, 0, to);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    return gradient;
  };
  const shape = (path: string, color: string | CanvasGradient) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  const line = (path: string, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  };
  const pale = mix(sea, paper, 22);
  const grounds: Record<AppIcon, CanvasGradient> = {
    files: down(mix(sea, paper, 62), sea),
    notes: down(paper, mix(graphite, paper, 9)),
    browser: down(mix(sea, paper, 88), mix(navy, sea, 62)),
    terminal: down(mix(paper, graphite, 22), graphite),
    photos: down(mix(sea, paper, 30), paper),
    settings: down(mix(graphite, paper, 24), mix(graphite, paper, 48)),
  };
  const ground = new Path2D();
  ground.roundRect(0, 0, 64, 64, 15);
  ctx.save();
  ctx.shadowColor = mix(graphite, "transparent", 45);
  ctx.shadowBlur = size / 7;
  ctx.shadowOffsetY = size / 22;
  ctx.fillStyle = grounds[app];
  ctx.fill(ground);
  ctx.restore();
  ctx.save();
  ctx.clip(ground);
  if (app === "files") {
    shape("M12 21a4 4 0 0 1 4-4h10l5 5h17a4 4 0 0 1 4 4v18H12z", mix(navy, sea, 55));
    shape("M17 24h30v12H17z", paper);
    shape("M10 30h44l-2.6 15a4 4 0 0 1-4 3.4H16.6a4 4 0 0 1-4-3.4z", down(paper, pale, 30, 49));
  } else if (app === "notes") {
    shape("M0 0h64v16H0z", down(mix(sea, paper, 78), sea, 0, 16));
    line("M13 28h30M13 38h22M13 48h13", mix(graphite, paper, 42), 3.6);
    shape("M32 51l2-8 17-17 6 6-17 17z", down(sea, mix(navy, sea, 50), 26, 51));
    shape("M32 51l2-8 6 6z", graphite);
  } else if (app === "browser") {
    ctx.beginPath();
    ctx.arc(32, 32, 20, 0, 7);
    ctx.fillStyle = down(mix(sea, paper, 12), mix(sea, paper, 46), 12, 52);
    ctx.fill();
    line("M12 32h40M14.5 22.5h35M14.5 41.5h35M32 12c-14 10-14 30 0 40M32 12c14 10 14 30 0 40", mix(navy, sea, 35), 2.4);
  } else if (app === "terminal") {
    line("M15 22l10 9-10 9", mix(sea, paper, 50), 5);
    line("M31 42h17", paper, 5);
  } else if (app === "photos") {
    ctx.beginPath();
    ctx.arc(44, 20, 7.5, 0, 7);
    ctx.fillStyle = down(mix(sea, paper, 45), sea, 12, 28);
    ctx.fill();
    shape("M-2 52 19 26q3-3 6 0l24 28v12H-2z", down(mix(sea, paper, 85), mix(navy, sea, 50), 24, 64));
    shape("M22 64 41 40q3-3 6 0l20 24z", down(mix(navy, sea, 45), navy, 38, 64));
  } else {
    line("M14 20h36M14 32h36M14 44h36", mix(paper, graphite, 60), 4);
    for (const [cx, cy] of [[40, 20], [23, 32], [35, 44]] as const) {
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, 7);
      ctx.fillStyle = paper;
      ctx.fill();
      ctx.strokeStyle = mix(navy, sea, 40);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  ctx.restore();
  // Light on the upper edge.
  ctx.beginPath();
  ctx.roundRect(1, 1, 62, 62, 14);
  ctx.strokeStyle = down(mix(paper, "transparent", 55), mix(paper, "transparent", 1), 0, 30);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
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
  write("09:41", WIDTH / 2, 23, 16, 600, "center");
  // Network, sound, battery.
  ctx.strokeStyle = paint.paper;
  ctx.lineWidth = 2.2;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.stroke(new Path2D("M1144 15q9-8 18 0M1148 19.5q5-4.5 10 0M1153 24h.01M1182 14.5h4l5-4v13l-5-4h-4zM1196 13.5q3 3.5 0 7M1218 11.5h24a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-24a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM1248 15.5v3"));
  box(1219, 14.5, 17, 5, 1);

  const frame = (title: string, app: AppIcon) => {
    ctx.save();
    ctx.shadowColor = mix(paint.graphite, "transparent", paint.dark ? 80 : 40);
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 18;
    fill(paper);
    box(500, 52, 676, 604, 16);
    ctx.restore();
    fill(graphite, 0.07);
    box(500, 52, 676, 46, [16, 16, 0, 0]);
    drawAppIcon(ctx, app, 530, 75, 28, paint);
    fill(graphite);
    write(title, 554, 81, 17, 600);
    // Minimise, maximise, close.
    ctx.strokeStyle = graphite;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.stroke(new Path2D("M1060 80h12M1100 69h12v12h-12zM1140 69l12 12m0-12-12 12"));
  };

  /** Draws only inside the box. */
  const within = (x: number, y: number, w: number, h: number, draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    draw();
    ctx.restore();
  };

  if (desktop.app === "notes") {
    frame(words.notes, "notes");
    fill(graphite, 0.045);
    box(500, 98, 212, 558, [0, 0, 0, 16]);
    const note = (desktop.note ?? words.empty).split("\n");
    const notes = desktop.old === "deleted" ? [words.fresh] : [words.fresh, words.old];
    const chosen = desktop.old === "selected" ? 1 : 0;
    notes.forEach((name, i) => {
      if (i === chosen) {
        fill(sea);
        box(510, 112 + i * 84, 192, 72, 12);
      }
      fill(i === chosen ? paint.paper : graphite);
      write(name, 526, 142 + i * 84, 18, 600);
      ctx.globalAlpha = 0.75;
      within(510, 112, 180, 200, () => write(i ? words.list[1] : note[0]!, 526, 168 + i * 84, 15));
    });
    const [title, lines] = chosen ? [words.list[0], words.list.slice(1).map((line) => `•  ${line}`)] : [words.fresh, note];
    fill(graphite);
    write(title, 742, 150, 30, 600);
    fill(graphite, !chosen && desktop.note === null ? 0.5 : 1);
    lines.forEach((line, i) => write(line, 742, 204 + i * 38, 21));
    if (!chosen && desktop.saved) {
      fill(link);
      write(`✓ ${words.saved}`, 1150, 148, 16, 600, "right");
    }
  }

  if (desktop.app === "browser") {
    frame(words.browser, "browser");
    within(500, 98, 676, 550, () => {
      ctx.translate(0, -desktop.scroll);
      if (!desktop.results) {
        fill(graphite);
        write(words.ask, 838, 166, 34, 600, "center");
      }
      const y = desktop.results ? 118 : 196;
      fill(graphite, 0.07);
      box(540, y, 596, 60, 30);
      fill(graphite, desktop.query ? 1 : 0.5);
      write(desktop.query || words.ask, 570, y + 37, 21);
      (desktop.results ? words.results : words.articles).forEach(([title, text], i) => {
        const top = y + 114 + i * 92;
        fill(link);
        write(title, 548, top, 23, 600);
        fill(graphite, 0.8);
        write(text, 548, top + 30, 18);
      });
    });
  }

  // The dock, with the name of the app that the pointer is on.
  fill(paint.dark ? paint.graphite : paint.paper, 0.6);
  box(1190, 90, 82, 524, 26);
  ctx.strokeStyle = paint.paper;
  ctx.globalAlpha = paint.dark ? 0.16 : 0.6;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  DOCK.forEach((app, i) => {
    const [x, y] = [at(PLACES.notes)[0], 140 + i * 84];
    drawAppIcon(ctx, app, x, y, 60, paint);
    if (app === desktop.app) {
      fill(paint.dark ? paint.paper : paint.graphite);
      box(x + 33, y - 9, 4, 18, 2);
    }
    const [left, top] = at(desktop.cursor);
    if ((app === "notes" || app === "browser") && Math.hypot(left - x, top - y) < 34) {
      ctx.font = '600 20px "Inter Variable", sans-serif';
      const width = ctx.measureText(words[app]).width + 32;
      fill(paint.graphite, 0.88);
      box(x - 50 - width, y - 19, width, 38, 12);
      fill(paint.paper);
      write(words[app], x - 50 - width / 2, y + 7, 20, 600, "center");
    }
  });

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
