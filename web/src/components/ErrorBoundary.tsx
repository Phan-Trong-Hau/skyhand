import { Component, type ReactNode, useCallback, useEffect, useState } from "react";
import { useText } from "../lib/language";
import { Button } from "./ui/button";

interface Props {
  /** Called once per error, after the broken page has gone. */
  onError: () => void;
  restart: () => void;
  children: ReactNode;
}

/** Shows a page that can still stop skyhand when the real one cannot be drawn. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? <Broken restart={this.props.restart} /> : this.props.children;
  }
}

// Uses as little as it can of what may just have failed.
function Broken({ restart }: { restart: () => void }) {
  const { broken } = useText();
  const [outcome, setOutcome] = useState<"stopped" | "failed" | null>(null);
  // Not over the session's socket, which is closed by now.
  const stop = useCallback(() => {
    setOutcome(null);
    fetch("/api/stop", { method: "POST" }).then(
      ({ ok }) => setOutcome(ok ? "stopped" : "failed"),
      () => setOutcome("failed"),
    );
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && stop();
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [stop]);
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p role="alert" className="max-w-[420px] text-pretty text-[14px] text-ink">
        {broken.text}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={restart}>{broken.reopen}</Button>
        <Button variant="danger" onClick={stop} aria-keyshortcuts="Escape" className="font-bold">
          STOP
        </Button>
      </div>
      <p role="status" className="min-h-5 text-[13px] text-ink-2">
        {outcome && broken[outcome]}
      </p>
    </main>
  );
}
