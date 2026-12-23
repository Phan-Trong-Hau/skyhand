import { useSkyhand } from "./lib/useSkyhand";

/** A bare page to drive the session with; the designed UI replaces it. */
export default function App() {
  const { state, start, end, arm, stop, confirm } = useSkyhand();
  const running = state.phase === "starting" || state.phase === "live";
  return (
    <main>
      <button type="button" onClick={() => void (running ? end() : start())}>
        {running ? "Kết thúc" : "Bắt đầu"}
      </button>
      <button type="button" onClick={arm}>
        Cho phép điều khiển
      </button>
      <button type="button" onClick={stop}>
        STOP
      </button>
      {state.confirm && (
        <button type="button" onClick={() => confirm(state.confirm!.id, true)}>
          Cho phép{state.confirm.voice && ` (${state.confirm.code})`}
        </button>
      )}
      <pre>{JSON.stringify(state, null, 2)}</pre>
    </main>
  );
}
