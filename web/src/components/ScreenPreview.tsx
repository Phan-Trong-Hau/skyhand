import { ChevronRight } from "lucide-react";
import * as m from "motion/react-m";
import { useState } from "react";
import { useText } from "../lib/language";

/** Collapsed by default: a preview of a screen that shows it repeats for ever. */
export function ScreenPreview({ screen }: { screen: MediaStream }) {
  const t = useText();
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t-hair border-hairline p-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:bg-well"
      >
        <ChevronRight
          className={`size-3.5 transition-transform duration-350 ease-spring ${open ? "rotate-90" : ""}`}
          aria-hidden
        />
        {t.preview.toggle}
      </button>
      {open && (
        <m.video
          ref={(video: HTMLVideoElement | null) => {
            if (video && video.srcObject !== screen) video.srcObject = screen;
          }}
          autoPlay
          muted
          playsInline
          aria-label={t.preview.label}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="mt-1 aspect-video w-full rounded-[10px] bg-black object-contain"
        />
      )}
    </div>
  );
}
