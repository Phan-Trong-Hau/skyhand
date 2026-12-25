/** Inline SVG from lucide's icon data. Runs at build time only. */
import {
  ArrowRight, ArrowUpRight, Check, Eye, FileKey, Hand, Hourglass, History, type IconNode, Keyboard,
  MessageCircleMore, Mic, Monitor, MousePointer2, OctagonX, ShieldAlert, ShieldCheck, Volume2, VolumeX,
} from "lucide";

const ICONS = {
  ArrowRight, ArrowUpRight, Check, Eye, FileKey, Hand, Hourglass, History, Keyboard,
  MessageCircleMore, Mic, Monitor, MousePointer2, OctagonX, ShieldAlert, ShieldCheck, Volume2, VolumeX,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, className = "size-5"): string {
  const shapes = ICONS[name]
    .map(([tag, attrs]) => {
      const list = Object.entries(attrs).map(([key, value]) => ` ${key}="${value}"`);
      return `<${tag}${list.join("")}/>`;
    })
    .join("");
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${className}">${shapes}</svg>`;
}
