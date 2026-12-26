import { text } from "./language";
import type { Level } from "./level";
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
  /** What the model has typed since its last Enter, which this may now send. */
  typed?: string[];
  /** And before that Enter, which may have gone to another window. */
  typedBefore?: string[];
  /** Whether it pressed keys that may have changed either, or put other text there. */
  typedEdited?: boolean;
  /** The screen with the target of a click or drag; null if it could not be kept. */
  picture?: Blob | null;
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
  /** Whether an action of the model's is under way. */
  acting: boolean;
  /** What goes unasked; null until the server has said. */
  level: Level | null;
  /** Whether the screen is still captured, also between sessions. */
  sharing: boolean;
  /** Whether the server captures the screen, so that the page need not ask for it. */
  served: boolean;
  /** Whether it is getting pictures right now. */
  watching: boolean;
  lines: Line[];
  /** How many older lines have been let go; numbers the rest. */
  dropped: number;
  actions: Action[];
  /** Whether the microphone is on; before a session goes live, whether it will be. */
  mic: boolean;
  /** Whether the model's voice is played. */
  speaker: boolean;
  /** The last message typed. */
  typed: Typed | null;
  /** What is wrong with the session, until it is put right. */
  warning: string | null;
  /** Counts failures to start, to tell one from the next with the same warning. */
  failures: number;
  /** Why the last message was not sent, until the next one is. */
  refusal: Notice | null;
  /** Why the microphone could not be opened, until it is. */
  /** Why control was not turned on, or went off. */
  armProblem: Notice | null;
  micProblem: Notice | null;
  speakerProblem: Notice | null;
  /** What went wrong when the level was last changed. */
  levelProblem: Notice | null;
  /** The server could not go on saving the session. */
  unsaved: boolean;
  /** The desktop does not say which window is active, so no keys are sent. */
  keysRefused: boolean;
  /** Locking the screen would not end the session, as nobody would notice. */
  lockUnseen: boolean;
  /** The STOP button that should be on the screen itself could not be shown. */
  stopMissing: boolean;
  /** Whether the server has an API key; null until it has said. */
  hasKey: boolean | null;
  /** Counts the starts that failed for want of one. */
  keyWanted: number;
  confirm: Confirm | null;
}

/** A new object each time, so that the same words can be shown again. */
export interface Notice {
  text: string;
}

export interface Typed {
  text: string;
  /** "refused" also when the session ended before an answer. */
  state: "sending" | "accepted" | "refused";
}

export type LocalEvent =
  | (Extract<ServerEvent, { type: "confirm_request" }> & { picture?: Blob | null })
  | { type: "starting"; mic?: boolean }
  | { type: "failed"; warning: string }
  | { type: "warning"; warning: string | null }
  | { type: "ended"; detail: string }
  | { type: "allow_clicked"; id: string }
  | { type: "stop_clicked" }
  | { type: "arm_checked"; problem: string | null }
  | { type: "mic"; on: boolean; problem?: string }
  | { type: "speaker"; on: boolean; problem?: string }
  | { type: "sharing"; on: boolean }
  | { type: "served"; on: boolean }
  | { type: "has_key"; on: boolean }
  | { type: "key_wanted" }
  | { type: "level_problem"; problem: string | null }
  | { type: "sending"; text: string }
  | { type: "not_sent"; reason: string };

const MAX_LINES = 200;
const MAX_ACTIONS = 50;

export const initialState: AppState = {
  phase: "idle",
  status: null,
  detail: "",
  armed: false,
  acting: false,
  level: null,
  sharing: false,
  served: false,
  watching: false,
  lines: [],
  dropped: 0,
  actions: [],
  mic: true,
  speaker: true,
  typed: null,
  warning: null,
  failures: 0,
  refusal: null,
  armProblem: null,
  micProblem: null,
  speakerProblem: null,
  levelProblem: null,
  unsaved: false,
  keysRefused: false,
  lockUnseen: false,
  stopMissing: false,
  hasKey: null,
  keyWanted: 0,
  confirm: null,
};

export function reduce(state: AppState, ev: ServerEvent | LocalEvent): AppState {
  const { confirm, speaker, typed, level, sharing, served, hasKey, keyWanted } = state;
  const kept = { speaker, level, sharing, served, hasKey, keyWanted }; // from one session to the next
  switch (ev.type) {
    case "starting":
      return { ...initialState, phase: "starting", mic: ev.mic ?? true, ...kept };
    case "failed":
      return { ...initialState, warning: ev.warning, failures: state.failures + 1, ...kept };
    case "warning":
      if (!("code" in ev)) return { ...state, warning: ev.warning };
      if (ev.code === "monitors") return { ...state, armProblem: { text: text().session.monitorsChanged } };
      if (ev.code === "lock") return { ...state, lockUnseen: true };
      return ev.code === "history" ? { ...state, unsaved: true } : { ...state, keysRefused: true };
    case "not_sent":
      return { ...state, refusal: { text: ev.reason } };
    case "mic":
      return { ...state, mic: ev.on, micProblem: ev.problem ? { text: ev.problem } : null };
    case "session_ended":
    case "mic_answer":
    case "speaker_answer":
      return state; // the session acts on it
    case "level":
      return { ...state, level: ev.level };
    case "level_problem":
      return { ...state, levelProblem: ev.problem ? { text: ev.problem } : null };
    case "sharing":
      return { ...state, sharing: ev.on };
    case "served":
      return { ...state, served: ev.on };
    case "has_key":
      return { ...state, hasKey: ev.on };
    case "key_wanted":
      return { ...state, keyWanted: keyWanted + 1 };
    case "screen":
      return { ...state, watching: ev.watching };
    case "speaker":
      return { ...state, speaker: ev.on, speakerProblem: ev.problem ? { text: ev.problem } : null };
    case "sending":
      return { ...state, typed: { text: ev.text, state: "sending" }, refusal: null };
    case "text_refused":
      return {
        ...state,
        typed: settle(typed, "refused"),
        refusal: { text: text().session[ev.reason === "busy" ? "textBusy" : "textEcho"] },
      };
    case "ended":
      return {
        ...state,
        phase: "ended",
        detail: ev.detail,
        stopMissing: false,
        armed: false,
        acting: false,
        watching: false,
        typed: settle(typed, "refused"),
        confirm: null,
      };
    case "status":
      return {
        ...state,
        phase: state.phase === "starting" ? "live" : state.phase,
        status: ev.state,
        detail: ev.detail,
      };
    case "armed":
      return { ...state, armed: ev.value, confirm: ev.value ? confirm : null };
    case "stop_button":
      return { ...state, stopMissing: !ev.shown };
    case "acting":
      return { ...state, acting: ev.value };
    case "stop_clicked":
      return { ...state, armed: false, confirm: null };
    case "arm_checked":
      return { ...state, armProblem: ev.problem ? { text: ev.problem } : null };
    case "transcript": {
      const open = state.lines.findLastIndex((line) => line.who === ev.who && !line.done);
      const line = state.lines[open];
      const lines = line
        ? state.lines.with(open, { ...line, text: line.text + ev.text })
        : [...state.lines, { who: ev.who, text: ev.text, done: false }];
      const extra = Math.max(0, lines.length - MAX_LINES);
      // The server flags the line it makes of a message it has taken.
      const accepted = ev.who === "user" && ev.typed === true;
      return {
        ...state,
        lines: lines.slice(extra),
        dropped: state.dropped + extra,
        typed: accepted ? settle(typed, "accepted") : typed,
      };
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
      const { id, name, args, code, voice, typed, typed_before, typed_edited } = ev;
      const confirm: Confirm = { id, name, args, code, voice, repeat: false, decision: "pending" };
      if (typed) confirm.typed = typed;
      if (typed_before) confirm.typedBefore = typed_before;
      if (typed_edited) confirm.typedEdited = true;
      if ("picture" in ev) confirm.picture = ev.picture;
      return { ...state, confirm };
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
    case "confirm_done":
      return confirm?.id === ev.id ? { ...state, confirm: null } : state;
    case "confirm_closed":
      // A voice approval acts at once; after our own click the countdown runs on.
      if (confirm?.id !== ev.id || (ev.allowed && confirm.decision === "countdown")) return state;
      return { ...state, confirm: null };
  }
}

function settle(typed: Typed | null, state: Typed["state"]): Typed | null {
  return typed?.state === "sending" ? { ...typed, state } : typed;
}

function close(lines: Line[], who?: Who): Line[] {
  return lines.map((line) =>
    !line.done && (!who || line.who === who) ? { ...line, done: true } : line,
  );
}
