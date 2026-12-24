import { useState } from "react";
import { LIMIT_ERROR } from "./describe";
import type { Action, AppState } from "./store";

/** The message being written. It leaves the box only when sent by the user. */
export interface Draft {
  text: string;
  /** It changed while an action may have been typing or pasting. */
  touched: boolean;
  edit: (text: string) => void;
}

// An action is reported when it is over, settling included.
const ACTION_MS = 3000;
const LATE_MS = 500; // for input that arrives after the report
const WRITES = new Set(["click", "drag", "type_text", "press_keys"]);
const NEVER_RAN = new Set([
  "control is off",
  "user did not approve",
  "busy",
  "blocked key combination",
  LIMIT_ERROR,
]);

/** Whether it may have changed text somewhere; one that was stopped may have. */
const mayWrite = ({ name, result }: Action): boolean =>
  WRITES.has(name) && !("error" in result && NEVER_RAN.has(result.error));

export function useDraft({ typed, actions }: AppState): Draft {
  const [draft, setDraft] = useState({ text: "", touched: false, at: -Infinity });
  const during = (at: number) =>
    actions.some(
      (action) =>
        at > action.at - ACTION_MS && at < action.at + LATE_MS && mayWrite(action),
    );

  const [seen, setSeen] = useState({ typed, actions });
  if (seen.typed !== typed || seen.actions !== actions) {
    setSeen({ typed, actions });
    let { text, touched } = draft;
    if (seen.typed !== typed && typed?.state === "accepted") text = without(typed.text, text);
    if (seen.actions !== actions && during(draft.at)) touched = true;
    setDraft({ ...draft, text, touched: touched && text !== "" });
  }

  const edit = (text: string) => {
    const at = Date.now();
    setDraft({ text, touched: text !== "" && (draft.touched || during(at)), at });
  };
  return { text: draft.text, touched: draft.touched, edit };
}

/** The draft without the message sent from it; more may have been typed since. */
function without(message: string, draft: string): string {
  const text = draft.trimStart();
  return text.startsWith(message) ? text.slice(message.length).trimStart() : draft;
}
