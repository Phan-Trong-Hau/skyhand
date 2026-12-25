import { useEffect, useState } from "react";
import type { AppState } from "./store";

/** The message being written. It leaves the box only when sent by the user. */
export interface Draft {
  text: string;
  /** The model is acting, or has just been: what is typed now may be its, so none is taken. */
  locked: boolean;
  edit: (text: string) => void;
}

// As long as the server takes no message after an action, see _TYPING_BLOCK in live.py.
const LOCK_MS = 2000;
// The server announces an action before any input, but that may still overtake the news.
const EARLY_MS = 150;

interface Edit {
  text: string;
  at: number;
}

/** The edits that a lock coming now would undo, after the last one that it would not. */
function recent(edits: Edit[], now: number): Edit[] {
  const settled = edits.findLastIndex(({ at }) => at <= now - EARLY_MS);
  return edits.slice(Math.max(0, settled));
}

export function useDraft({ typed, acting }: AppState): Draft {
  const [edits, setEdits] = useState<Edit[]>([{ text: "", at: -Infinity }]);
  const [locked, setLocked] = useState(acting);
  const { text } = edits.at(-1)!;

  const [seen, setSeen] = useState({ typed, acting });
  if (seen.typed !== typed || seen.acting !== acting) {
    setSeen({ typed, acting });
    let kept = edits;
    if (acting && !locked) {
      setLocked(true);
      kept = [recent(edits, Date.now())[0]!];
    }
    if (seen.typed !== typed && typed?.state === "accepted") {
      kept = [{ text: without(typed.text, kept.at(-1)!.text), at: -Infinity }];
    }
    setEdits(kept);
  }

  useEffect(() => {
    if (acting || !locked) return;
    const timer = setTimeout(setLocked, LOCK_MS, false);
    return () => clearTimeout(timer);
  }, [acting, locked]);

  const edit = (text: string) => {
    if (locked || acting) return;
    const at = Date.now();
    setEdits([...recent(edits, at), { text, at }]);
  };
  return { text, locked: locked || acting, edit };
}

/** The draft without the message sent from it; more may have been typed since. */
function without(message: string, draft: string): string {
  const text = draft.trimStart();
  return text.startsWith(message) ? text.slice(message.length).trimStart() : draft;
}
