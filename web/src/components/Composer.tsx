import clsx from "clsx";
import { ArrowUp, Lock, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import * as m from "motion/react-m";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import type { Draft } from "../lib/draft";
import { useText } from "../lib/language";
import { MAX_TEXT, messageText, textLength } from "../lib/protocol";
import type { Session } from "../lib/useSkyhand";

const IME_KEY = 229; // some input methods end a word with this and no isComposing

interface Props {
  session: Session;
  draft: Draft;
}

/** Its length, if that is too much. */
const excessOf = (text: string): number | null => {
  const length = textLength(text.trim());
  return length > MAX_TEXT ? length : null;
};

/** What the composer shows, for screen readers. Always mounted, or it may go unread. */
export function ComposerStatus({ draft }: { draft: Draft }) {
  const t = useText();
  return (
    <div role="status" className="sr-only">
      {draft.locked && <p>{t.composer.locked}</p>}
      {excessOf(draft.text) !== null && <p>{t.composer.tooLongStatus(MAX_TEXT)}</p>}
    </div>
  );
}

/**
 * Where the user types. The model controls this window too, so a message leaves
 * only on Enter or the button: never on blur, on a timer or on reconnecting.
 */
export function Composer({ session, draft }: Props) {
  const t = useText();
  const { state, sendText, setMic, setSpeaker } = session;
  const { phase, mic, speaker, typed } = state;
  const box = useRef<HTMLTextAreaElement>(null);
  const live = phase === "live";
  const excess = excessOf(draft.text);
  const ready = live && !draft.locked && typed?.state !== "sending" && messageText(draft.text) !== null;

  const typing = live && !mic;
  const before = useRef(phase);
  useEffect(() => {
    if (before.current === "starting" && typing) box.current?.focus({ preventScroll: true });
    before.current = phase;
  }, [phase, typing]);

  const send = () => {
    if (ready) sendText(draft.text);
    box.current?.focus({ preventScroll: true }); // the button is about to be disabled
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const composing = event.nativeEvent.isComposing || event.keyCode === IME_KEY;
    if (event.key !== "Enter" || event.shiftKey || composing) return;
    event.preventDefault();
    if (!event.repeat) send();
  };

  return (
    <div
      role="group"
      aria-label={t.composer.label}
      className="m-2 mt-0 shrink-0 rounded-[18px] bg-well shadow-[inset_0_0_0_.5px_var(--hairline)] has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-accent/70"
    >
      <div id="composer-note">
        {draft.locked && (
          <m.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="m-1.5 mb-0 flex gap-2 rounded-[13px] bg-amber-soft px-2.5 py-2 text-pretty text-[12px] text-amber-ink"
          >
            <Lock className="mt-px size-3.5 shrink-0" aria-hidden />
            {t.composer.locked}
          </m.p>
        )}
      </div>
      <textarea
        ref={box}
        rows={1}
        value={draft.text}
        readOnly={draft.locked}
        onChange={(event) => draft.edit(event.target.value)}
        onKeyDown={onKeyDown}
        aria-label={t.composer.message}
        aria-describedby="composer-note composer-length composer-hint"
        aria-invalid={excess !== null}
        aria-keyshortcuts="Enter"
        enterKeyHint="send"
        placeholder={live ? t.composer.placeholder : t.composer.placeholderOff}
        className="scroller block field-sizing-content max-h-[132px] short:max-h-[72px] min-h-[38px] w-full resize-none select-text bg-transparent px-3.5 pb-1 pt-2.5 text-[14px] leading-[1.4] text-ink outline-none placeholder:text-ink-2"
      />
      <div className="flex items-center gap-1 p-1.5 pt-0">
        <Toggle
          label={t.composer.mic}
          title={mic ? t.composer.micOff : t.composer.micOn}
          on={mic} disabled={!live} onChange={setMic}>
          {mic ? <Mic /> : <MicOff />}
        </Toggle>
        <Toggle
          label={t.composer.speaker}
          title={speaker ? t.composer.speakerOff : t.composer.speakerOn}
          on={speaker} onChange={setSpeaker}>
          {speaker ? <Volume2 /> : <VolumeX />}
        </Toggle>
        <span className="ml-1 mr-1 min-w-0 flex-1 text-right">
          {/* The model can type here too, so what is typed is never an approval. */}
          <span
            id="composer-hint"
            className={clsx("block text-balance text-[11px] leading-[1.25] text-ink-2", excess !== null && "sr-only")}
          >
            {t.composer.hint}
          </span>
          <span id="composer-length" className="text-[12px] tabular-nums text-stop-ink">
            {excess !== null && t.composer.tooLong(excess, MAX_TEXT)}
          </span>
        </span>
        <button
          type="button"
          onClick={send}
          disabled={!ready}
          aria-label={t.composer.send}
          title={t.composer.sendTitle}
          className="press grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-on hover:brightness-110 disabled:bg-track disabled:text-ink-3"
        >
          <ArrowUp className="size-[18px]" strokeWidth={2.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}

interface ToggleProps {
  label: string;
  title: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}

function Toggle({ label, title, on, disabled, onChange, children }: ToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={clsx(
        "press grid size-8 shrink-0 place-items-center rounded-full hover:bg-well disabled:text-ink-3 [&>svg]:size-[17px]",
        on ? "text-ink" : "bg-track text-ink-2",
      )}
    >
      {children}
    </button>
  );
}
