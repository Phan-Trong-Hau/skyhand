/**
 * Inline SVG on a grid of 24, all with one stroke. The small signs are lucide's; the pictures of what skyhand does
 * are drawn here, each with one part filled in a light tone of its colour. Runs at build time only.
 */
import { ArrowRight, ArrowUpRight, Check, type IconNode, Pause, Play, Volume2, VolumeX } from "lucide";

const SIGNS = { ArrowRight, ArrowUpRight, Check, Pause, Play, Volume2, VolumeX } satisfies Record<string, IconNode>;

const BUBBLE = "M5.5 4h13A2.5 2.5 0 0 1 21 6.5v7a2.5 2.5 0 0 1-2.5 2.5h-6l-4.3 3.7a.4.4 0 0 1-.7-.3V16h-2A2.5 2.5 0 0 1 3 13.500v-7A2.5 2.5 0 0 1 5.5 4z";
/** The toned shape, with an outline; then the lines; then what is solid. */
const PICTURES = {
  approve: [BUBBLE, "m8.6 10.2 2.4 2.4 4.6-4.9"],
  target: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M3.5 8V6A2.5 2.5 0 0 1 6 3.500h2M16 3.500h2A2.5 2.5 0 0 1 20.5 6v2M20.5 16v2a2.5 2.5 0 0 1-2.5 2.500h-2M8 20.500H6A2.5 2.5 0 0 1 3.5 18v-2", "M12 10.800a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.400z"],
  stop: ["M9.2 3.500h5.600a2 2 0 0 1 1.4.600l3.7 3.700a2 2 0 0 1 .6 1.400v5.600a2 2 0 0 1-.6 1.400l-3.7 3.700a2 2 0 0 1-1.4.600H9.200a2 2 0 0 1-1.4-.600l-3.7-3.700a2 2 0 0 1-.6-1.400V9.200a2 2 0 0 1 .6-1.400l3.7-3.700a2 2 0 0 1 1.4-.600z", "", "M10.2 9h3.600A1.2 1.2 0 0 1 15 10.200v3.600a1.2 1.2 0 0 1-1.2 1.200h-3.600A1.2 1.2 0 0 1 9 13.800v-3.600A1.2 1.2 0 0 1 10.2 9z"],
  limit: ["M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z", "M12 9.500v4l2.6 1.600M9.5 2.800h5M12 2.800V6M18.3 6.200l1.2 1.2"],
  type: ["M5.3 5.800h13.400a2.5 2.5 0 0 1 2.5 2.500v7.400a2.5 2.5 0 0 1-2.5 2.500H5.300a2.5 2.5 0 0 1-2.5-2.500V8.300a2.5 2.5 0 0 1 2.5-2.500z", "M6.8 9.700h.01M10.27 9.700h.01M13.73 9.700h.01M17.2 9.700h.01M8.5 14.300h7"],
  interrupt: ["M15.3 5h3.400a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3.400a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M3.3 10.500v3M6.5 7.500v9M9.7 9.800v4.400M15.7 9.300v5.400M18.3 9.300v5.4"],
  watch: ["M2.6 12.700a1.5 1.5 0 0 1 0-1.400C4.2 8.3 7.6 5.5 12 5.500s7.8 2.8 9.4 5.800a1.5 1.5 0 0 1 0 1.400c-1.6 3-5 5.8-9.4 5.800s-7.8-2.8-9.4-5.800z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  history: ["M12 4.500a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z", "M12 8.300V12l2.6 1.7", "", "M4.7 13.700A7.5 7.5 0 1 0 6 7.500L3.7 9.700M3.7 5.500v4.200h4.2"],
  microphone: ["M12 2.800A3.4 3.4 0 0 1 15.4 6.200v5a3.4 3.4 0 0 1-6.8 0v-5A3.4 3.4 0 0 1 12 2.800z", "M5.3 11a6.7 6.7 0 0 0 13.4 0M12 17.700v3.500M8.8 21.200h6.4"],
  screen: ["M5.3 3.800h13.400a2.5 2.5 0 0 1 2.5 2.500v7.900a2.5 2.5 0 0 1-2.5 2.500H5.300a2.5 2.5 0 0 1-2.5-2.500V6.300a2.5 2.5 0 0 1 2.5-2.500z", "M12 16.700v3.800M8.3 20.500h7.4"],
  message: [BUBBLE, "M7.7 8.500h8.600M7.7 11.800h5"],
  window: ["M5.5 4.300h13A2.5 2.5 0 0 1 21 6.800v10.400a2.5 2.5 0 0 1-2.5 2.500h-13A2.5 2.5 0 0 1 3 17.200V6.800a2.5 2.5 0 0 1 2.5-2.500z", "M3 9.300h18M6.3 6.800h.01M9 6.800h.01M7 13.200h6"],
  page: ["M7 2.800h6.700L19 8.100v10.600a2.5 2.5 0 0 1-2.5 2.500H7a2.5 2.5 0 0 1-2.5-2.500V5.300A2.5 2.5 0 0 1 7 2.800z", "M13.7 2.800v3.300a2 2 0 0 0 2 2H19M8.3 12.300h7M8.3 16h4.7"],
  key: ["M8 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10z", "M11.6 12.4 20.5 3.500M16.3 7.700l3 3"],
  unlocked: ["M7 10.500h10a2.5 2.5 0 0 1 2.5 2.500v5.500A2.5 2.5 0 0 1 17 21H7a2.5 2.5 0 0 1-2.5-2.500V13A2.5 2.5 0 0 1 7 10.500z", "M8 10.500V7a4 4 0 0 1 7.7-1.500M12 14.500v2.5"],
} satisfies Record<string, [tone: string, lines: string, solid?: string, bare?: string]>;

export type IconName = keyof typeof SIGNS | keyof typeof PICTURES;

const isPicture = (name: IconName): name is keyof typeof PICTURES => Object.hasOwn(PICTURES, name);

function picture([tone, lines, solid, instead]: [string, string, string?, string?]) {
  const filled = `<path d="${tone}" fill="currentColor" fill-opacity=".16"${instead ? ' stroke="none"' : ""}/>`;
  return `${filled}<path d="${[lines, instead].join("")}"/>${solid ? `<path d="${solid}" fill="currentColor" stroke="none"/>` : ""}`;
}

export function icon(name: IconName, className = "size-5"): string {
  const shapes = isPicture(name)
    ? picture(PICTURES[name])
    : SIGNS[name]
        .map(([tag, attrs]) => `<${tag}${Object.entries(attrs).map(([key, value]) => ` ${key}="${value}"`).join("")}/>`)
        .join("");
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${className}">${shapes}</svg>`;
}

/** A picture on a tile, for the points of a section. */
export const tile = (name: IconName) => `<span class="tile">${icon(name, "size-6")}</span>`;
