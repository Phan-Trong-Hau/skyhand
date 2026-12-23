import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { type ReactNode, useEffect } from "react";
import { ActionFeed } from "./components/ActionFeed";
import { ConfirmSheet } from "./components/ConfirmSheet";
import { ControlDock } from "./components/ControlDock";
import { ScreenPreview } from "./components/ScreenPreview";
import { Stage } from "./components/Stage";
import { StatusBar } from "./components/StatusBar";
import { Toast } from "./components/Toast";
import { Transcript } from "./components/Transcript";
import { Segmented } from "./components/ui/segmented";
import { useMediaQuery } from "./lib/hooks";
import { type Session, useSkyhand } from "./lib/useSkyhand";

export default function App() {
  return <Window session={useSkyhand()} />;
}

export function Window({ session }: { session: Session }) {
  const { state, screen, stop, confirm } = session;
  const wide = useMediaQuery("(min-width: 1000px)");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") stop();
    };
    // Capturing, so that no widget can swallow it.
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [stop]);

  const started = state.phase !== "idle";
  const feed = (
    <>
      <ActionFeed actions={state.actions} />
      {screen && <ScreenPreview screen={screen} />}
    </>
  );
  const transcript = <Transcript lines={state.lines} dropped={state.dropped} />;
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig
        reducedMotion="user"
        transition={{ type: "spring", visualDuration: 0.35, bounce: 0.18 }}
      >
        <div className="relative flex h-dvh flex-col overflow-hidden">
          <StatusBar state={state} />
          {/* In a short window this scrolls; the dock stays where it is. */}
          <main
            inert={state.confirm !== null}
            className="flex min-h-0 flex-1 max-[999px]:flex-col max-[999px]:overflow-y-auto"
          >
            {started && wide && (
              <Panel title="Hoạt động" from={-24} className="mb-3 ml-3 w-[300px]">
                {feed}
              </Panel>
            )}
            <Stage session={session} compact={!wide} />
            {started && wide && (
              <Panel title="Hội thoại" from={24} className="mb-3 mr-3 w-[300px]">
                {transcript}
              </Panel>
            )}
            {started && !wide && (
              <section className="glass mx-3 mb-[92px] flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-[20px]">
                <Segmented
                  label="Bảng"
                  tabs={[
                    { name: "Hội thoại", content: transcript },
                    { name: "Hoạt động", content: feed },
                  ]}
                />
              </section>
            )}
          </main>
          <ConfirmSheet confirm={state.confirm} answer={confirm} />
          <ControlDock session={session} />
          <Toast warning={state.warning} />
          {state.armed && <div className="armed-frame" />}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

interface PanelProps {
  title: string;
  from: number;
  className: string;
  children: ReactNode;
}

function Panel({ title, from, className, children }: PanelProps) {
  return (
    <m.section
      aria-label={title}
      initial={{ opacity: 0, x: from }}
      animate={{ opacity: 1, x: 0 }}
      className={`glass flex shrink-0 flex-col overflow-hidden rounded-[20px] ${className}`}
    >
      <h2 className="px-4 pb-1 pt-3.5 text-[13px] font-semibold text-ink">{title}</h2>
      {children}
    </m.section>
  );
}
