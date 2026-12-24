import type { ConnectionStatus, ServerEvent, ToolResult, Who } from "./protocol";

export type Phase = "idle" | "starting" | "live" | "ended";

export interface Line {
  who: Who;
  text: string;
  done: boolean;
}

export interface Action {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: ToolResult;
  at: number;
}

export interface Confirm {
  id: string;
  name: string;
  args: Record<string, unknown>;
  code: string;
  /** Whether saying the code can still approve; if not, only the button can. */
  voice: boolean;
  /** The phrase was said but ignored, and has to be said again. */
  repeat: boolean;
  /** "countdown" once the user clicked Allow: the server acts 3 s later. */
  decision: "pending" | "countdown";
}

export interface AppState {
  phase: Phase;
  status: ConnectionStatus | null;
  detail: string;
  armed: boolean;
  lines: Line[];
  /** How many older lines have been let go; numbers the rest. */
  dropped: number;
  actions: Action[];
  warning: string | null;
  confirm: Confirm | null;
}

export type LocalEvent =
  | { type: "starting" }
  | { type: "failed"; warning: string }
  | { type: "warning"; warning: string | null }
  | { type: "ended"; detail: string }
  | { type: "allow_clicked"; id: string }
  | { type: "stop_clicked" };

const MAX_LINES = 200;
const MAX_ACTIONS = 50;

export const initialState: AppState = {
  phase: "idle",
  status: null,
  detail: "",
  armed: false,
  lines: [],
  dropped: 0,
  actions: [],
  warning: null,
  confirm: null,
};

export function reduce(state: AppState, ev: ServerEvent | LocalEvent): AppState {
  const { confirm } = state;
  switch (ev.type) {
    case "starting":
      return { ...initialState, phase: "starting" };
    case "failed":
      return { ...initialState, warning: ev.warning };
    case "warning":
      return "code" in ev ? state : { ...state, warning: ev.warning }; // the server's has no UI yet
    case "text_refused":
      return state;
    case "ended":
      return { ...state, phase: "ended", detail: ev.detail, armed: false, confirm: null };
    case "status":
      return {
        ...state,
        phase: state.phase === "starting" ? "live" : state.phase,
        status: ev.state,
        detail: ev.detail,
      };
    case "armed":
      return { ...state, armed: ev.value, confirm: ev.value ? confirm : null };
    case "stop_clicked":
      return { ...state, armed: false, confirm: null };
    case "transcript": {
      const open = state.lines.findLastIndex((line) => line.who === ev.who && !line.done);
      const line = state.lines[open];
      const lines = line
        ? state.lines.with(open, { ...line, text: line.text + ev.text })
        : [...state.lines, { who: ev.who, text: ev.text, done: false }];
      const extra = Math.max(0, lines.length - MAX_LINES);
      return { ...state, lines: lines.slice(extra), dropped: state.dropped + extra };
    }
    case "turn_complete":
      return { ...state, lines: close(state.lines) };
    case "interrupted":
      return { ...state, lines: close(state.lines, "model") };
    case "action": {
      const { id, name, args, result } = ev;
      return {
        ...state,
        actions: [...state.actions, { id, name, args, result, at: Date.now() }].slice(-MAX_ACTIONS),
        confirm: confirm?.id === id ? null : confirm,
      };
    }
    case "confirm_request": {
      const { id, name, args, code, voice } = ev;
      return { ...state, confirm: { id, name, args, code, voice, repeat: false, decision: "pending" } };
    }
    case "confirm_voice": {
      if (confirm?.id !== ev.id) return state;
      const voice = confirm.voice && ev.state !== "off";
      return { ...state, confirm: { ...confirm, voice, repeat: voice } };
    }
    case "allow_clicked":
      return confirm?.id === ev.id
        ? { ...state, confirm: { ...confirm, decision: "countdown" } }
        : state;
    case "confirm_closed":
      // A voice approval acts at once; after our own click the countdown runs on.
      if (confirm?.id !== ev.id || (ev.allowed && confirm.decision === "countdown")) return state;
      return { ...state, confirm: null };
  }
}

function close(lines: Line[], who?: Who): Line[] {
  return lines.map((line) =>
    !line.done && (!who || line.who === who) ? { ...line, done: true } : line,
  );
}
