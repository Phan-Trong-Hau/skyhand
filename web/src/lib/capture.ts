/** Screen capture rules and JPEG frames. */

export function checkSurface(settings: MediaTrackSettings): "ok" | "unknown" | "rejected" {
  // Clicks are mapped onto the whole monitor, so a window or tab would be wrong.
  if (settings.displaySurface === undefined) return "unknown";
  return settings.displaySurface === "monitor" ? "ok" : "rejected";
}

export function frameSize(w: number, h: number, max = 1536): [number, number] {
  const scale = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}
