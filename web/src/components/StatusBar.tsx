import clsx from "clsx";
import { Eye, History, MousePointer2, Settings, ShieldCheck, ShieldOff, ShieldQuestion } from "lucide-react";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";
import { useText } from "../lib/language";
import type { Text } from "../lib/text/en";
import type { AppState } from "../lib/store";

const ICONS = { ask: ShieldQuestion, needed: ShieldCheck, full: ShieldOff };

interface Props {
  state: AppState;
  browsing: boolean;
  browse: () => void;
  /** Whether the choice of a level is open. */
  choosing: boolean;
  openLevels: () => void;
  /** Whether the settings are open. */
  setting: boolean;
  openSettings: () => void;
}

export function StatusBar({ state, browsing, browse, choosing, openLevels, setting, openSettings }: Props) {
  const t = useText();
  const [label, dot] = connection(state, t);
  const LevelIcon = ICONS[state.level ?? "needed"];
  return (
    <header className="relative z-41 grid shrink-0 grid-cols-[1fr_auto] items-center gap-x-4 px-5 pt-3 min-[960px]:h-14 min-[960px]:grid-cols-[1fr_auto_1fr] min-[960px]:pt-0">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-2 text-[15px] font-semibold tracking-[-.02em] text-ink">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-[18px]" />
          <span className="max-[560px]:sr-only">Skyhand</span>
        </span>
        <span
          role="status"
          className="flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-well px-2.5 text-[12px] font-medium text-ink-2"
        >
          <span className={clsx("size-[7px] rounded-full", dot)} />
          {label}
        </span>
      </div>
      <div
        role="status"
        className="flex flex-wrap justify-center gap-x-2 max-[959px]:order-last max-[959px]:col-span-2 max-[959px]:justify-self-center"
      >
        {state.watching && (
          <span className="flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full bg-well px-3 text-[13px] font-medium text-ink max-[959px]:mt-2">
            <Eye className="size-3.5" aria-hidden />
            {t.bar.watching}
          </span>
        )}
        {state.armed && (
          <m.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex h-7 items-center gap-1.5 rounded-full bg-amber px-3.5 text-[13px] font-semibold text-amber-on max-[959px]:mt-2"
          >
            <MousePointer2 className="size-3.5" fill="currentColor" aria-hidden />
            {t.bar.armed}
          </m.span>
        )}
      </div>
      <div className="flex h-7 items-center gap-2.5 justify-self-end">
        {state.phase === "live" && <SessionTimer />}
        {state.level && (
          <button
            type="button"
            onClick={openLevels}
            disabled={choosing || setting || state.confirm !== null || state.phase === "starting"}
            aria-label={t.bar.level(t.levels[state.level].name)}
            aria-haspopup="dialog"
            title={t.levels[state.level].text}
            className={clsx(
              "press flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium disabled:text-ink-3",
              state.level === "full" ? "bg-amber-soft text-amber-ink" : "bg-well text-ink-2 hover:text-ink",
            )}
          >
            <LevelIcon className="size-3.5" aria-hidden />
            <span className="max-[500px]:hidden">{t.levels[state.level].name}</span>
          </button>
        )}
        {/* This bar is above the approval sheet, so the button waits for its answer. */}
        <button
          type="button"
          onClick={browse}
          disabled={choosing || setting || state.confirm !== null}
          aria-label={t.history}
          aria-expanded={browsing}
          aria-controls={browsing ? "history" : undefined}
          className={clsx(
            "press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium disabled:text-ink-3",
            browsing ? "bg-track text-ink" : "bg-well text-ink-2 hover:text-ink",
          )}
        >
          <History className="size-3.5" aria-hidden />
          <span className="max-sm:hidden">{t.history}</span>
        </button>
        <button
          type="button"
          onClick={openSettings}
          disabled={choosing || setting || state.confirm !== null || state.phase === "starting"}
          aria-label={t.settings}
          aria-haspopup="dialog"
          title={t.settings}
          className="press grid size-7 place-items-center rounded-full bg-well text-ink-2 hover:text-ink disabled:text-ink-3"
        >
          <Settings className="size-3.5" aria-hidden />
        </button>
      </div>
    </header>
  );
}

function connection({ phase, status }: AppState, { bar }: Text): [label: string, dot: string] {
  if (phase === "idle") return [bar.idle, "bg-ink-3"];
  if (phase === "ended") {
    return status === "error" ? [bar.error, "bg-stop"] : [bar.ended, "bg-ink-3"];
  }
  if (phase === "starting" || !status) return [bar.starting, "bg-accent"];
  if (status === "connected") return [bar.connected, "bg-ok"];
  if (status === "error") return [bar.error, "bg-stop"];
  return [status === "connecting" ? bar.connecting : bar.reconnecting, "bg-amber"];
}

/** Counts from when it appears, so a new session starts at zero. */
function SessionTimer() {
  const t = useText();
  const [start] = useState(Date.now);
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - start) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span
      aria-label={t.bar.timer}
      className="text-[13px] max-[440px]:hidden font-medium leading-6 tabular-nums text-ink-2"
    >
      {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
    </span>
  );
}
