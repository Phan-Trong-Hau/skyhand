import clsx from "clsx";
import { ArrowDown, Hand, Mic, MicOff } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { actionLabel } from "../lib/describe";
import type { Confirm } from "../lib/store";
import { Button } from "./ui/button";
import { VisibleText } from "./VisibleText";

export const WAKE_MS = 1000; // a click meant for the previous request must not land here
const DELAY_S = 3; // the server's, after our click

interface Props {
  confirm: Confirm | null;
  /** Whether the microphone is on. */
  mic: boolean;
  answer: (id: string, allow: boolean) => void;
}

type SheetProps = Props & { confirm: Confirm };

export function ConfirmSheet({ confirm, ...props }: Props) {
  return (
    <AnimatePresence>
      {confirm && <Sheet key="sheet" confirm={confirm} {...props} />}
    </AnimatePresence>
  );
}

function Sheet({ confirm, ...props }: SheetProps) {
  const present = useIsPresent();
  const sheet = useRef<HTMLDivElement>(null);
  // Read while rendering: the page behind goes inert, and loses focus, on commit.
  const [opener] = useState(() => document.activeElement);
  useLayoutEffect(() => {
    if (present) return;
    const focused = document.activeElement;
    const ours = focused === document.body || sheet.current?.contains(focused);
    if (ours && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }, [present, opener]);
  return (
    // The scrim is a sibling: a fading parent would cut off the sheet's own blur.
    <div
      inert={!present}
      aria-hidden={!present}
      className="absolute inset-0 z-40 flex justify-center px-3 pb-24 pt-14 max-md:pt-20"
    >
      <m.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-scrim"
      />
      <m.div
        ref={sheet}
        role="alertdialog"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-args confirm-notice"
        tabIndex={-1}
        initial={{ opacity: 0, y: -40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -24, scale: 0.98 }}
        className="sheet relative my-auto flex max-h-full w-full max-w-[460px] flex-col overflow-y-auto rounded-[26px] p-5 outline-none"
      >
        {/* Keyed, so that nothing of one request carries over to the next. The code
            differs even if an id comes back. */}
        <Request
          key={`${confirm.id} ${confirm.code}`}
          confirm={confirm}
          {...props}
          sheet={sheet}
        />
      </m.div>
    </div>
  );
}

function Request({
  confirm: { id, name, args, code, voice, typed, repeat, decision },
  mic,
  answer,
  sheet,
}: SheetProps & { sheet: RefObject<HTMLDivElement | null> }) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    // The sheet itself, never a button: a stray Space or Enter does nothing.
    sheet.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setAwake(true), WAKE_MS);
    return () => clearTimeout(timer);
  }, [sheet]);
  const { box, content, more, read, onScroll } = useReadToEnd();
  const label = actionLabel(name, args);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-amber text-amber-on">
          <Hand className="size-[22px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="confirm-title" className="title-2 font-semibold text-ink">
            {decision === "countdown" ? "Đã cho phép" : "Cho phép thao tác này?"}
          </h2>
          <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">
            {label !== name && `${label} · `}
            <code className="font-mono text-[12px]">
              <VisibleText text={name} />
            </code>
          </p>
        </div>
      </div>

      <div className="relative mt-4 flex min-h-[96px] flex-col">
        <div
          ref={box}
          id="confirm-args"
          role="group"
          aria-label="Tham số"
          tabIndex={0}
          onScroll={onScroll}
          className="min-h-0 select-text overflow-y-auto rounded-2xl bg-well px-4 py-3 text-[13px] focus-visible:-outline-offset-3"
        >
          <dl ref={content}>
            {Object.entries(args).map(([key, value]) => (
              <div key={key} className="py-1">
                <dt className="flex justify-between gap-3 text-[12px] text-ink-2 [overflow-wrap:anywhere]">
                  <VisibleText text={key} />
                  {typeof value === "string" && (
                    <span className="shrink-0">{value.length} ký tự</span>
                  )}
                </dt>
                {/* break-spaces: a run of spaces takes its full room, like any text. */}
                <dd className="mt-0.5 whitespace-break-spaces font-mono leading-[1.55] text-ink [overflow-wrap:anywhere]">
                  <Value value={value} />
                </dd>
              </div>
            ))}
            {typed && (
              <div className="py-1">
                <dt className="text-[12px] text-ink-2">Chữ skyhand đã gõ từ lần Enter trước</dt>
                {typed.map((text, i) => (
                  <dd
                    key={i}
                    className="mt-0.5 whitespace-break-spaces font-mono leading-[1.55] text-ink [overflow-wrap:anywhere]"
                  >
                    <Value value={text} />
                  </dd>
                ))}
              </div>
            )}
            {Object.keys(args).length === 0 && <div className="text-ink-2">Không có tham số.</div>}
          </dl>
        </div>
        {more && (
          <button
            type="button"
            onClick={() => {
              const { current } = box;
              current?.scrollBy({ top: current.clientHeight * 0.7, behavior: "smooth" });
            }}
            className="press absolute inset-x-0 bottom-2 mx-auto flex h-8 w-fit items-center gap-1.5 rounded-full bg-amber px-3.5 text-[13px] font-semibold text-amber-on shadow-control"
          >
            <ArrowDown className="size-3.5" strokeWidth={2.5} aria-hidden />
            Còn nữa, cuộn xuống
          </button>
        )}
      </div>

      <div id="confirm-notice" role="status" className="mt-4 shrink-0">
        {decision === "countdown" ? (
          <Countdown />
        ) : (
          <HowToAnswer
            mic={mic}
            voice={voice && mic}
            repeat={repeat}
            phrase={read ? `cho phép ${code}` : null}
          />
        )}
      </div>

      {decision === "countdown" ? (
        <Button onClick={() => answer(id, false)} className="mt-3 shrink-0">
          Huỷ và tắt điều khiển
        </Button>
      ) : (
        <>
          <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
            <Button onClick={() => answer(id, false)}>Từ chối</Button>
            <Button variant="primary" disabled={!awake || !read} onClick={() => answer(id, true)}>
              Cho phép
            </Button>
          </div>
          <p className="mt-3 shrink-0 text-balance text-center text-[12px] text-ink-2">
            Bấm nút thì có {DELAY_S} giây để quay lại cửa sổ cần thao tác. Sau 30 giây không trả lời
            là từ chối.
          </p>
        </>
      )}
    </>
  );
}

/**
 * Whether a scroller has content below, and whether its end has been in view
 * since it last changed size. Its height must not depend on the answer.
 */
function useReadToEnd() {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDListElement>(null);
  const [{ more, read }, set] = useState({ more: true, read: false });
  const measure = (keep: boolean) => {
    const { scrollHeight, scrollTop, clientHeight } = box.current!;
    const more = scrollHeight - scrollTop - clientHeight >= 2; // it may be fractional
    set((old) => ({ more, read: !more || (keep && old.read) }));
  };
  useLayoutEffect(() => {
    measure(false);
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(box.current!);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);
  return { box, content, more, read, onScroll: () => measure(true) };
}

interface HowToAnswerProps {
  mic: boolean;
  voice: boolean;
  repeat: boolean;
  phrase: string | null;
}

function HowToAnswer({ mic, voice, repeat, phrase }: HowToAnswerProps) {
  const Icon = voice ? Mic : MicOff;
  return (
    <p className="flex items-center gap-3 px-1 text-[13px] text-ink-2">
      <Icon className={clsx("size-[18px] shrink-0", voice && "text-accent-ink")} aria-hidden />
      {voice ? (
        <span>
          <strong className="block text-[17px] font-semibold tracking-[-.01em] text-ink">
            {phrase ? `Nói “${phrase}”` : "Xem hết để hiện câu nói"}
          </strong>
          {repeat
            ? "Chưa nhận câu vừa rồi vì skyhand đang nói. Đợi skyhand nói xong rồi nói lại, hoặc bấm nút."
            : "Nói xong thì im lặng một chút. Nói “không” để từ chối."}
        </span>
      ) : (
        `${mic ? "Không duyệt bằng giọng nói được nữa" : "Micro đang tắt"}. Chỉ nút bên dưới mới cho phép được.`
      )}
    </p>
  );
}

function Value({ value }: { value: unknown }) {
  if (value === "") return <span className="text-ink-2">(trống)</span>;
  if (typeof value === "string") return <VisibleText text={value} />;
  if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string")) {
    return (
      <span className="flex flex-wrap gap-1.5 py-0.5">
        {value.map((key, i) => (
          <kbd
            key={i}
            className="rounded-[7px] bg-raised px-2 py-0.5 font-sans text-[13px] font-medium shadow-control"
          >
            <VisibleText text={key} />
          </kbd>
        ))}
      </span>
    );
  }
  return <VisibleText text={JSON.stringify(value)} />;
}

function Countdown() {
  const [left, setLeft] = useState(DELAY_S);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-amber-soft px-4 py-3.5 text-amber-ink">
      <m.span
        key={left}
        role="timer"
        initial={{ opacity: 0, scale: 1.4 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-9 text-center text-[40px] font-semibold leading-none tabular-nums"
      >
        {left}
      </m.span>
      <p className="text-pretty text-[13px]">
        <strong className="block text-[15px] font-semibold">Bấm vào cửa sổ cần thao tác</strong>
        {left > 0 ? "Phím sẽ được gửi tới cửa sổ đang chọn khi đếm xong." : "Đang thực hiện…"}
      </p>
    </div>
  );
}
