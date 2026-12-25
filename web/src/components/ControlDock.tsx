import clsx from "clsx";
import { Keyboard, Mic, X } from "lucide-react";
import { useText } from "../lib/language";
import type { Session } from "../lib/useSkyhand";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";

export function ControlDock({ session }: { session: Session }) {
  const t = useText();
  const { state, start, end, arm, stop } = session;
  const { phase, armed } = state;
  const running = phase === "starting" || phase === "live";
  return (
    // Above the confirmation sheet's scrim: STOP must always be in reach.
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex justify-center px-3">
      <div
        role="toolbar"
        aria-label={t.dock.label}
        className="glass pointer-events-auto flex items-center gap-1.5 rounded-full p-2 sm:gap-2"
      >
        {running ? (
          <Button onClick={end} className="max-sm:px-4">
            <X className="size-4 max-sm:hidden" aria-hidden />
            {phase === "live" ? t.dock.end : t.cancel}
          </Button>
        ) : (
          <>
            <Button
              variant="primary"
              onClick={() => void start({ mic: true })}
              className="max-sm:px-4"
            >
              <Mic className="size-4 max-sm:hidden" aria-hidden />
              {t.start}
            </Button>
            <Button
              onClick={() => void start({ mic: false })}
              aria-label={t.dock.typeOnlyLabel}
              title={t.dock.typeOnlyTitle}
              className="max-md:w-11 max-md:px-0"
            >
              <Keyboard className="size-4 shrink-0" aria-hidden />
              <span className="max-md:hidden">{t.dock.typeOnly}</span>
            </Button>
          </>
        )}
        {/* Off and of no use before a session, when a narrow dock has no room for it. */}
        <label
          className={clsx(
            "flex h-11 items-center gap-2.5 px-2 text-[13px] font-medium leading-tight text-ink has-disabled:text-ink-2 sm:px-3",
            !running && "max-sm:hidden",
          )}
        >
          <Switch
            checked={armed}
            disabled={phase !== "live"}
            onCheckedChange={(on) => (on ? arm() : stop("switch"))}
          />
          {t.dock.allowControl}
        </label>
        <Button
          variant={running ? "danger" : "dangerQuiet"}
          onClick={() => stop()}
          aria-keyshortcuts="Escape"
          title={t.dock.stopTitle}
          className="text-[15px] font-bold sm:min-w-[132px]"
        >
          STOP
          <kbd className="rounded-[5px] bg-current/6 px-1.5 font-sans text-[11px] font-semibold leading-[18px] max-sm:hidden">
            <span>Esc</span>
          </kbd>
        </Button>
      </div>
    </div>
  );
}
