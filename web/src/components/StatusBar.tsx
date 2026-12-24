import clsx from "clsx";
import { History, MousePointer2, ShieldCheck, Zap } from "lucide-react";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";
import type { AppState } from "../lib/store";

interface Props {
  state: AppState;
  browsing: boolean;
  browse: () => void;
  /** Whether the page asks about the click mode. */
  asking: boolean;
  changeMode: () => void;
}

export function StatusBar({ state, browsing, browse, asking, changeMode }: Props) {
  const [label, dot] = connection(state);
  return (
    <header className="relative z-41 grid shrink-0 grid-cols-[1fr_auto] items-center gap-x-4 px-5 pt-3 md:h-14 md:grid-cols-[1fr_auto_1fr] md:pt-0">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-2 text-[15px] font-semibold tracking-[-.02em] text-ink">
          <img src="/favicon.svg" alt="" className="size-[18px]" />
          skyhand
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
        className="max-md:order-last max-md:col-span-2 max-md:justify-self-center"
      >
        {state.armed && (
          <m.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex h-7 items-center gap-1.5 rounded-full bg-amber px-3.5 text-[13px] font-semibold text-amber-on max-md:mt-2"
          >
            <MousePointer2 className="size-3.5" fill="currentColor" aria-hidden />
            {state.fast ? "Đang điều khiển, bấm không hỏi" : "Đang cho phép điều khiển"}
          </m.span>
        )}
      </div>
      <div className="flex h-7 items-center gap-2.5 justify-self-end">
        {state.phase === "live" && <SessionTimer />}
        {state.phase === "live" && (
          <button
            type="button"
            onClick={changeMode}
            // Going back to safe is always possible.
            disabled={!state.fast && (asking || state.confirm !== null)}
            aria-label={`Chế độ bấm: ${state.fast ? "Nhanh. Về An toàn" : "An toàn. Đổi sang Nhanh"}`}
            aria-haspopup={state.fast ? undefined : "dialog"}
            title={state.fast ? "Bấm không hỏi. Bấm để về An toàn" : "Hỏi trước mỗi cú bấm. Bấm để đổi"}
            className={clsx(
              "press flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium disabled:text-ink-3",
              state.fast ? "bg-amber text-amber-on" : "bg-well text-ink-2 hover:text-ink",
            )}
          >
            {state.fast ? (
              <Zap className="size-3.5" aria-hidden />
            ) : (
              <ShieldCheck className="size-3.5" aria-hidden />
            )}
            {state.fast ? "Nhanh" : "An toàn"}
          </button>
        )}
        {/* This bar is above the approval sheet, so the button waits for its answer. */}
        <button
          type="button"
          onClick={browse}
          disabled={asking || state.confirm !== null}
          aria-label="Lịch sử"
          aria-expanded={browsing}
          aria-controls={browsing ? "history" : undefined}
          className={clsx(
            "press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium disabled:text-ink-3",
            browsing ? "bg-track text-ink" : "bg-well text-ink-2 hover:text-ink",
          )}
        >
          <History className="size-3.5" aria-hidden />
          <span className="max-sm:hidden">Lịch sử</span>
        </button>
      </div>
    </header>
  );
}

function connection({ phase, status }: AppState): [label: string, dot: string] {
  if (phase === "idle") return ["Chưa kết nối", "bg-ink-3"];
  if (phase === "ended") {
    return status === "error" ? ["Lỗi", "bg-stop"] : ["Đã kết thúc", "bg-ink-3"];
  }
  if (phase === "starting" || !status) return ["Đang bắt đầu", "bg-accent"];
  if (status === "connected") return ["Đã kết nối", "bg-ok"];
  if (status === "error") return ["Lỗi", "bg-stop"];
  return [status === "connecting" ? "Đang kết nối" : "Đang kết nối lại", "bg-amber"];
}

/** Counts from when it appears, so a new session starts at zero. */
function SessionTimer() {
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
      aria-label="Thời gian phiên"
      className="text-[13px] max-[440px]:hidden font-medium leading-6 tabular-nums text-ink-2"
    >
      {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
    </span>
  );
}
