import clsx from "clsx";
import { ImageOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { useText } from "../lib/language";

type Point = [number, number]; // 0-1000 across the screen
type Look = "wait" | "shown" | "failed";

// The share of the screen's width and height that is cut out: exactly what the server
// compares before the click, see src/skyhand/frames.py.
const SHARE = [60 / 384, 30 / 216] as const;

interface Props {
  picture: Blob | null;
  /** One for a click; for a drag, where it starts and ends. */
  points: Point[];
  look: Look;
  onLook: (look: Look) => void;
}

/** The places about to be pressed, cut out of the picture of the screen. */
export function TargetPicture({ picture, points, look, onLook }: Props) {
  const t = useText();
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  // The sheet keeps one request for its whole life, so this runs once.
  useEffect(() => {
    let gone = false;
    const draw = async () => {
      if (!picture || points.length === 0) throw new Error("nothing to show");
      const bitmap = await createImageBitmap(picture);
      if (gone) return bitmap.close();
      const [width, height] = [Math.floor(bitmap.width * SHARE[0]), Math.floor(bitmap.height * SHARE[1])];
      points.forEach(([x, y], i) => {
        const canvas = canvases.current[i]!;
        [canvas.width, canvas.height] = [width, height];
        const [left, top] = [start(x, bitmap.width, width), start(y, bitmap.height, height)];
        canvas.getContext("2d")!.drawImage(bitmap, left, top, width, height, 0, 0, width, height);
        const mark = canvas.nextElementSibling as HTMLElement;
        mark.style.left = `${(((x / 1000) * bitmap.width - left) / width) * 100}%`;
        mark.style.top = `${(((y / 1000) * bitmap.height - top) / height) * 100}%`;
      });
      bitmap.close();
      onLook("shown");
    };
    draw().catch(() => gone || onLook("failed"));
    return () => void (gone = true);
  }, []);

  if (look === "failed") {
    return (
      <p
        id="confirm-target"
        className="mt-4 flex shrink-0 items-center gap-2.5 rounded-2xl bg-stop-soft px-4 py-3 text-[13px] font-medium text-stop-ink"
      >
        <ImageOff className="size-[18px] shrink-0" aria-hidden />
        {t.target.missing}
      </p>
    );
  }
  return (
    <div id="confirm-target" className="mt-4 flex shrink-0 gap-2.5">
      {points.map(([x, y], i) => {
        const place = points.length === 1 ? "click" : i === 0 ? "from" : "to";
        return (
          <figure key={i} className="min-w-0 flex-1">
            <div
              role="img"
              aria-label={t.target.label(place, x, y)}
              className="relative overflow-hidden rounded-2xl bg-well shadow-[inset_0_0_0_.5px_var(--hairline)]"
            >
              <canvas
                ref={(canvas) => void (canvases.current[i] = canvas)}
                width={240} // until it is drawn
                height={120}
                className="block h-auto w-full"
              />
              {/* A dot, found by a line above and below it: a ring would hide the label. */}
              <span
                data-mark
                className={clsx("pointer-events-none absolute size-0", look === "wait" && "opacity-0")}
              >
                {["size-[7px]", "-mt-9 h-9 w-1", "mt-9 h-9 w-1"].map((shape) => (
                  <span
                    key={shape}
                    className={clsx(
                      "absolute -translate-1/2 rounded-full bg-stop shadow-[0_0_0_1.5px_white]",
                      shape,
                    )}
                  />
                ))}
              </span>
            </div>
            {points.length > 1 && (
              <figcaption className="mt-1 text-center text-[12px] text-ink-2">
                {i === 0 ? t.target.from : t.target.to}
              </figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}

/** Where the cut-out begins along one side: around the point, but on the screen. */
function start(at: number, size: number, length: number): number {
  return Math.max(0, Math.min((at / 1000) * size - length / 2, size - length));
}
