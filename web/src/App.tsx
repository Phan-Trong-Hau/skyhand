import { AnimatePresence, domAnimation, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import clsx from "clsx";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ActionFeed } from "./components/ActionFeed";
import { Composer, ComposerStatus } from "./components/Composer";
import { ConfirmSheet } from "./components/ConfirmSheet";
import { ControlDock } from "./components/ControlDock";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { HistoryPanel } from "./components/HistoryPanel";
import { LevelSheet } from "./components/LevelSheet";
import { ScreenPreview } from "./components/ScreenPreview";
import { Stage } from "./components/Stage";
import { SettingsSheet } from "./components/SettingsSheet";
import { StatusBar } from "./components/StatusBar";
import { Toasts } from "./components/Toast";
import { Transcript } from "./components/Transcript";
import { Segmented } from "./components/ui/segmented";
import { useDraft } from "./lib/draft";
import { useMediaQuery } from "./lib/hooks";
import { useLanguage, useText } from "./lib/language";
import type { Phase } from "./lib/store";
import { type Session, useSkyhand } from "./lib/useSkyhand";

export default function App() {
  // Starting over needs a new client too: the old one's state may be what broke.
  const [attempt, setAttempt] = useState(0);
  return <Page key={attempt} restart={() => setAttempt(attempt + 1)} />;
}

function Page({ restart }: { restart: () => void }) {
  const session = useSkyhand();
  return (
    <ErrorBoundary onError={session.end} restart={restart}>
      <Window session={session} />
    </ErrorBoundary>
  );
}

/** `suggestions` go above the message box; only the site's demo has any. */
export function Window({ session, suggestions }: { session: Session; suggestions?: ReactNode }) {
  const { state, screen, stop, confirm, setLevel, pause, resume, loadKey } = session;
  const t = useText();
  const language = useLanguage();
  useEffect(() => void (document.documentElement.lang = language), [language]);
  const wide = useMediaQuery("(min-width: 1000px)");
  const draft = useDraft(state); // here, to outlive a change of layout
  const [browsing, setBrowsing] = useState(false);
  // The choice of a level: in which phase it was opened, and whether that paused control.
  const [choosing, setChoosing] = useState<{ phase: Phase; paused: boolean } | null>(null);
  const openLevels = () => {
    // The server lets the level rise only while control is off, and some time after an
    // action. It also keeps the model from choosing: paused, it can press nothing.
    if (state.armed) pause();
    setBrowsing(false);
    setChoosing({ phase: state.phase, paused: state.armed });
  };
  const closeLevels = () => {
    if (choosing?.paused) resume();
    setChoosing(null);
  };
  const overtaken = choosing && (state.phase !== choosing.phase || state.confirm !== null);
  useEffect(() => {
    if (overtaken) closeLevels();
  }, [overtaken]);
  const [setting, setSetting] = useState<"needed" | "settings" | null>(null);
  const openSettings = (what: "needed" | "settings" = "settings") => {
    setBrowsing(false);
    closeLevels();
    setSetting(what);
  };
  const asked = useRef(state.keyWanted);
  useEffect(() => {
    if (state.keyWanted > asked.current) openSettings("needed");
    asked.current = state.keyWanted;
  }, [state.keyWanted]);
  const busy = state.phase === "starting" || state.confirm !== null;
  useEffect(() => {
    if (busy) setSetting(null);
  }, [busy]);
  // From the tray of the desktop app, which asks again until it is taken.
  useEffect(() => {
    const onSettings = (event: Event) => {
      event.preventDefault();
      if (!busy) openSettings();
    };
    addEventListener("skyhand:settings", onSettings);
    return () => removeEventListener("skyhand:settings", onSettings);
  });
  // A new session is to be watched, not covered by the old ones.
  useEffect(() => {
    if (state.phase === "starting") setBrowsing(false);
  }, [state.phase]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      stop("esc");
      setBrowsing(false);
      setChoosing(null);
      setSetting(null);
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
  const transcript = (
    <Transcript lines={state.lines} dropped={state.dropped} spoken={state.speaker} />
  );
  const composer = (
    <>
      {suggestions}
      <Composer session={session} draft={draft} />
    </>
  );
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig
        reducedMotion="user"
        transition={{ type: "spring", visualDuration: 0.35, bounce: 0.18 }}
      >
        <div className="relative flex h-dvh flex-col overflow-hidden">
          <StatusBar
            state={state}
            browsing={browsing}
            browse={() => setBrowsing(!browsing)}
            choosing={choosing !== null}
            openLevels={openLevels}
            setting={setting !== null}
            openSettings={() => openSettings()}
          />
          <div className="relative flex min-h-0 flex-1 flex-col">
            {/* In a short window this scrolls; the dock stays where it is. */}
            <main
              inert={state.confirm !== null || choosing !== null || setting !== null || browsing}
              className={clsx(
                "flex min-h-0 flex-1 transition-opacity duration-200 max-[999px]:flex-col max-[999px]:overflow-y-auto",
                browsing && "opacity-0",
              )}
            >
              {started && wide && (
                <Panel title={t.activity} from={-24} className="ml-3">
                  {feed}
                </Panel>
              )}
              <Stage session={session} compact={!wide} />
              {started && wide && (
                <Panel title={t.conversation} from={24} className="mr-3">
                  {transcript}
                  {composer}
                </Panel>
              )}
              {started && !wide && (
                <section className="glass mx-3 mb-[92px] flex min-h-[340px] short:min-h-[260px] flex-1 flex-col overflow-hidden rounded-[20px]">
                  <Segmented
                    label={t.panels}
                    tabs={[
                      { id: "transcript", name: t.conversation, content: transcript },
                      { id: "feed", name: t.activity, content: feed },
                    ]}
                  />
                  {composer}
                </section>
              )}
            </main>
            <AnimatePresence>
              {browsing && (
                <HistoryPanel
                  key="history"
                  wide={wide}
                  armed={state.armed}
                  held={state.confirm !== null}
                  close={() => setBrowsing(false)}
                />
              )}
            </AnimatePresence>
          </div>
          <ConfirmSheet confirm={state.confirm} mic={state.mic} answer={confirm} />
          {state.level && (
            <LevelSheet
              open={choosing !== null && !overtaken}
              level={state.level}
              paused={choosing?.paused ?? false}
              close={closeLevels}
              choose={(level) => void setLevel(level).then(closeLevels)}
            />
          )}
          <SettingsSheet
            open={busy ? null : setting}
            proceed={() => setSetting("settings")}
            close={() => setSetting(null)}
            saved={() => void loadKey()}
          />
          <ControlDock session={session} />
          <Toasts state={state} />
          <ComposerStatus draft={draft} />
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
      // Below 1280px the dock reaches over the panels, so they end above it.
      className={`glass mb-3 flex w-[300px] shrink-0 max-[1279px]:mb-[92px] flex-col overflow-hidden rounded-[20px] ${className}`}
    >
      <h2 className="px-4 pb-1 pt-3.5 text-[13px] font-semibold text-ink">{title}</h2>
      {children}
    </m.section>
  );
}
