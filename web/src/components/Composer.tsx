import clsx from "clsx";
import { ArrowUp, Mic, MicOff, TriangleAlert, Volume2, VolumeX } from "lucide-react";
import * as m from "motion/react-m";
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import type { Draft } from "../lib/draft";
import { MAX_TEXT, messageText, textLength } from "../lib/protocol";
import type { Session } from "../lib/useSkyhand";

const TOUCHED = "Tin này thay đổi khi skyhand đang thao tác. Hãy đọc lại trước khi gửi.";
const IME_KEY = 229; // some input methods end a word with this and no isComposing

interface Props {
  session: Session;
  draft: Draft;
}

const tooLong = (text: string): string | null => {
  const length = textLength(text.trim());
  return length > MAX_TEXT ? `Quá dài: ${length}/${MAX_TEXT}` : null;
};

/** What the composer shows, for screen readers. Always mounted, or it may go unread. */
export function ComposerStatus({ draft }: { draft: Draft }) {
  return (
    <div role="status" className="sr-only">
      {draft.touched && <p>{TOUCHED}</p>}
      {tooLong(draft.text) && <p>Tin nhắn quá dài, tối đa {MAX_TEXT} ký tự.</p>}
    </div>
  );
}

/**
 * Where the user types. The model controls this window too, so a message leaves
 * only on Enter or the button: never on blur, on a timer or on reconnecting.
 */
export function Composer({ session, draft }: Props) {
  const { state, sendText, setMic, setSpeaker } = session;
  const { phase, mic, speaker, typed } = state;
  const box = useRef<HTMLTextAreaElement>(null);
  const live = phase === "live";
  const excess = tooLong(draft.text);
  const ready = live && typed?.state !== "sending" && messageText(draft.text) !== null;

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
      aria-label="Soạn tin nhắn"
      className="m-2 mt-0 shrink-0 rounded-[18px] bg-well shadow-[inset_0_0_0_.5px_var(--hairline)] has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-accent/70"
    >
      <div id="composer-note">
        {draft.touched && (
          <m.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="m-1.5 mb-0 flex gap-2 rounded-[13px] bg-amber-soft px-2.5 py-2 text-pretty text-[12px] text-amber-ink"
          >
            <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            {TOUCHED}
          </m.p>
        )}
      </div>
      <textarea
        ref={box}
        rows={1}
        value={draft.text}
        onChange={(event) => draft.edit(event.target.value)}
        onKeyDown={onKeyDown}
        aria-label="Tin nhắn"
        aria-describedby="composer-note composer-length composer-hint"
        aria-invalid={excess !== null}
        aria-keyshortcuts="Enter"
        enterKeyHint="send"
        placeholder={live ? "Nhắn cho skyhand" : "Gửi được khi phiên đang chạy"}
        className="scroller block field-sizing-content max-h-[132px] short:max-h-[72px] min-h-[38px] w-full resize-none select-text bg-transparent px-3.5 pb-1 pt-2.5 text-[14px] leading-[1.4] text-ink outline-none placeholder:text-ink-2"
      />
      <div className="flex items-center gap-1 p-1.5 pt-0">
        <Toggle label="Micro" on={mic} disabled={!live} onChange={setMic}>
          {mic ? <Mic /> : <MicOff />}
        </Toggle>
        <Toggle label="Loa" on={speaker} onChange={setSpeaker}>
          {speaker ? <Volume2 /> : <VolumeX />}
        </Toggle>
        <span className="ml-1 mr-1 min-w-0 flex-1 text-right">
          {/* The model can type here too, so what is typed is never an approval. */}
          <span
            id="composer-hint"
            className={clsx("block text-balance text-[11px] leading-[1.25] text-ink-2", excess && "sr-only")}
          >
            Gõ chữ không duyệt được: hãy nói hoặc bấm nút.
          </span>
          <span id="composer-length" className="text-[12px] tabular-nums text-stop-ink">
            {excess}
          </span>
        </span>
        <button
          type="button"
          onClick={send}
          disabled={!ready}
          aria-label="Gửi"
          title="Gửi (Enter). Xuống dòng: Shift+Enter"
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
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}

function Toggle({ label, on, disabled, onChange, children }: ToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={`${on ? "Tắt" : "Bật"} ${label.toLowerCase()}`}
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
