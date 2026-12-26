import clsx from "clsx";
import { MessageCircleWarning } from "lucide-react";
import * as m from "motion/react-m";
import { useState } from "react";
import { errorHint } from "../lib/describe";
import { useLimitReached } from "../lib/hooks";
import { useText } from "../lib/language";
import type { OrbMode } from "../lib/orb";
import type { AppState } from "../lib/store";
import type { Text } from "../lib/text/en";
import type { Session } from "../lib/useSkyhand";
import { OnboardingCard } from "./OnboardingCard";
import { Orb } from "./Orb";
import { Button } from "./ui/button";

/** The centre of the window: the orb and one line on what is going on. */
export function Stage({ session, compact }: { session: Session; compact: boolean }) {
  const t = useText();
  const { state, micLevel, outLevel } = session;
  const [mode, setMode] = useState<OrbMode>("idle");
  const limited = useLimitReached(state) && state.phase === "live";
  const idle = state.phase === "idle";
  const compactLive = compact && !idle;
  const { title, text, detail } = describe(state, mode, t);
  return (
    <section
      aria-label={t.status}
      className={clsx(
        "flex flex-col items-center",
        compactLive ? "shrink-0 pb-2" : "min-h-0 flex-1 overflow-y-auto pb-24",
      )}
    >
      {/* The canvas is larger than the orb, to leave room for its glow. */}
      <Orb
        state={state}
        micLevel={micLevel}
        outLevel={outLevel}
        onMode={setMode}
        className={clsx(
          "pointer-events-none shrink-0",
          idle
            ? "-mb-7 mt-auto size-[210px] max-sm:-mb-6 max-sm:size-[160px]"
            : compact
              ? "-my-3 size-[190px] short:-my-2 short:size-[110px]"
              : "-mb-8 mt-auto size-[400px]",
        )}
      />
      {idle && <OnboardingCard level={state.level} served={state.served} />}
      {/* The live regions stay mounted, or their first message may go unread. */}
      <div
        role="status"
        className={clsx(
          "shrink-0 px-6 text-center transition-opacity duration-200",
          state.confirm && "opacity-0", // the sheet covers half of it
        )}
      >
        {!idle && (
          <m.div key={title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className={clsx("font-semibold text-ink", compact ? "title-2" : "title-1")}>
              {title}
            </h1>
            <p className="mx-auto mt-1.5 max-w-[340px] text-balance text-[14px] text-ink-2">
              {text}
            </p>
            {detail && (
              <p className="mx-auto mt-3 max-w-[340px] select-text break-words font-mono text-[12px] text-ink-2">
                {detail}
              </p>
            )}
          </m.div>
        )}
      </div>
      {state.sharing && (idle || state.phase === "ended") && (
        <div className="mt-5 flex max-w-[400px] shrink-0 flex-col items-center gap-2.5 px-6 text-center text-[13px] text-ink-2">
          <p className="text-pretty">
            {t.stage.sharing}
          </p>
          <Button onClick={session.stopSharing}>{t.stage.stopSharing}</Button>
        </div>
      )}
      <div role="status" className="shrink-0 px-4">
        {limited && (
          <m.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="mt-5 flex max-w-[400px] gap-3 rounded-2xl bg-amber-soft p-4 text-[13px] text-amber-ink"
          >
            <MessageCircleWarning className="mt-px size-[18px] shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">{t.stage.limit}</strong> {t.stage.limitText}
            </span>
          </m.div>
        )}
      </div>
      {!compactLive && <div className="mb-auto" />}
    </section>
  );
}

function describe(
  { phase, status, detail, armed, confirm, mic, speaker, sharing, served }: AppState,
  mode: OrbMode,
  { stage }: Text,
): { title: string; text: string; detail?: string } {
  if (phase === "ended") {
    if (status !== "error") {
      return {
        title: detail ? stage.stopped : stage.ended,
        text: detail || stage.startAgain,
      };
    }
    return {
      title: stage.failed,
      text: errorHint(detail) ?? stage.tryAgain,
      detail,
    };
  }
  if (phase === "starting") {
    const ask = mic ? stage.pickAndMic : stage.pick;
    const text = sharing || served ? stage.almost : ask;
    return { title: stage.starting, text };
  }
  if (status === "error") {
    return { title: stage.error, text: errorHint(detail) ?? stage.geminiError, detail };
  }
  if (status === "reconnecting") {
    return {
      title: stage.reconnecting,
      // Nothing is listening: speech is only understood through the connection.
      text: mic ? `${stage.deaf} ${stage.howToStop}` : stage.howToStop,
      detail,
    };
  }
  if (status !== "connected") {
    return { title: stage.connecting, text: mic ? stage.almostTalk : stage.almost };
  }
  if (confirm) return { title: stage.waiting, text: stage.nothingDone };
  if (mode === "acting") {
    const text = mic ? stage.sayStop : stage.pressStop;
    return { title: stage.acting, text };
  }
  if (mode === "speaking") {
    const text = mic ? stage.interrupt : stage.interruptTyping;
    return { title: speaker ? stage.speaking : stage.answering, text };
  }
  if (!mic) {
    return {
      title: stage.ready,
      text: armed
        ? stage.readyArmed
        : stage.readyOff,
    };
  }
  return {
    title: stage.listening,
    text: armed ? stage.listeningArmed : stage.listeningOff,
  };
}
