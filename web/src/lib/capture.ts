/** Screen capture rules and JPEG frames. */

export function checkSurface(settings: MediaTrackSettings): "ok" | "unknown" | "rejected" {
  // Clicks are mapped onto the whole monitor, so a window or tab would be wrong.
  if (settings.displaySurface === undefined) return "unknown";
  return settings.displaySurface === "monitor" ? "ok" : "rejected";
}

/**
 * Whether there is more than one monitor; no browser but Chromium says. The
 * virtual pointer belongs to no monitor, so it might press on one not shared.
 */
export function manyMonitors(): boolean {
  return (globalThis.screen as (Screen & { isExtended?: boolean }) | undefined)?.isExtended === true;
}

/** Call it when the monitors change. Returns how to stop that. */
export function onMonitorChange(listener: () => void): () => void {
  const display = globalThis.screen as (Screen & Partial<EventTarget>) | undefined;
  display?.addEventListener?.("change", listener);
  return () => display?.removeEventListener?.("change", listener);
}

export function frameSize(w: number, h: number, max = 1536): [number, number] {
  const scale = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}
