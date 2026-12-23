import { useEffect, useRef } from "react";
import { useMediaQuery } from "../lib/hooks";
import { type OrbMode, OrbPainter, orbMode } from "../lib/orb";
import type { AppState } from "../lib/store";

const AUDIBLE = 0.01;

interface Props {
  state: AppState;
  micLevel: () => number;
  outLevel: () => number;
  /** Called only when the mode changes, never per frame. */
  onMode: (mode: OrbMode) => void;
  className?: string;
}

export function Orb({ state, micLevel, outLevel, onMode, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const latest = useRef({ state, micLevel, outLevel, onMode });
  useEffect(() => {
    latest.current = { state, micLevel, outLevel, onMode };
  });

  useEffect(() => {
    const element = canvas.current!;
    const ctx = element.getContext("2d");
    const painter = new OrbPainter();
    let size = 0;
    let mode: OrbMode | null = null;
    let heardAt = -Infinity;
    let last = 0;
    let request = 0;

    const fit = () => {
      const scale = Math.min(devicePixelRatio || 1, 2);
      size = element.clientWidth;
      element.width = element.height = Math.round(size * scale);
      ctx?.setTransform(scale, 0, 0, scale, 0, 0);
      if (ctx && mode) painter.draw(ctx, size); // resizing cleared it
    };
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      const { state, micLevel, outLevel, onMode } = latest.current;
      const out = outLevel();
      const time = Date.now();
      if (out > AUDIBLE) heardAt = time;
      const next = orbMode(state, heardAt, time);
      const changed = next !== mode;
      if (changed) onMode((mode = next));
      if (still) {
        if (!changed) return;
        painter.settle(next);
      } else {
        const level = next === "speaking" ? out : next === "listening" ? micLevel() : 0;
        painter.step(next, level, Math.min((now - last) / 1000, 0.05));
        last = now;
      }
      if (ctx) painter.draw(ctx, size);
    };
    const run = () => {
      cancelAnimationFrame(request);
      if (!document.hidden) request = requestAnimationFrame(tick);
    };

    fit();
    run();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      document.removeEventListener("visibilitychange", run);
    };
  }, [still]);

  return <canvas ref={canvas} aria-hidden className={className} />;
}
