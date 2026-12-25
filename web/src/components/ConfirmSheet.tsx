import clsx from "clsx";
import { ArrowDown, Hand, Mic, MicOff } from "lucide-react";
import * as m from "motion/react-m";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { actionLabel, targets } from "../lib/describe";
import type { Confirm } from "../lib/store";
import { TargetPicture } from "./TargetPicture";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";
import { VisibleText } from "./VisibleText";

export const WAKE_MS = 1000; // a click meant for the previous request must not land here
const DELAY_S = 3; // the server's, after our click

interface Props {
  confirm: Confirm | null;
  /** Whether the microphone is on. */
  mic: boolean;
  answer: (id: string, allow: boolean) => void;
}

export function ConfirmSheet({ confirm, ...props }: Props) {
  const target = confirm && presses(confirm.name) ? "confirm-target " : "";
  return (
    <Sheet
      open={confirm !== null}
      labelledBy="confirm-title"
      describedBy={`${target}confirm-args confirm-notice`}
    >
      {/* Keyed, so that nothing of one request carries over to the next. The code
          differs even if an id comes back. */}
      {(sheet) =>
        confirm && (
          <Request
            key={`${confirm.id} ${confirm.code}`}
            confirm={confirm}
            {...props}
            sheet={sheet}
          />
        )
      }
    </Sheet>
  );
}

/** Whether it presses a place on the screen, not a key. */
const presses = (name: string) => name === "click" || name === "drag";

type RequestProps = Props & { confirm: Confirm; sheet: RefObject<HTMLDivElement | null> };

function Request({
  confirm: { id, name, args, code, voice, typed, typedBefore, typedEdited, picture, repeat, decision },
  mic,
  answer,
  sheet,
}: RequestProps) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setAwake(true), WAKE_MS);
    return () => clearTimeout(timer);
  }, [sheet]);
  const { box, content, more, read, onScroll } = useReadToEnd();
  const label = actionLabel(name, args);
  // A click is approved for what it will hit, so that has to be in view first.
  const points = presses(name) ? targets(name, args) : null;
  const [look, setLook] = useState<"wait" | "shown" | "failed">("wait");
  const ready = read && (!points || look === "shown");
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

      {points && (
        <TargetPicture picture={picture ?? null} points={points} look={look} onLook={setLook} />
      )}

      <div className={clsx("relative mt-4 flex flex-col", points ? "min-h-[76px]" : "min-h-[96px]")}>
        <div
          ref={box}
          id="confirm-args"
          role="group"
          aria-label="Tham số"
          tabIndex={0}
          onScroll={onScroll}
          className="min-h-0 select-text overflow-y-auto rounded-2xl bg-well px-4 py-3 text-[13px] focus-visible:-outline-offset-3"
        >
          <dl ref={content} className={clsx(points && "flex flex-wrap gap-x-6")}>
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
            {typed && <Typed title="Chữ skyhand đã gõ từ lần Enter trước" pieces={typed} />}
            {typedBefore && (
              <Typed
                title="Đã gõ trước lần Enter đó, có thể vẫn chưa gửi ở cửa sổ khác"
                pieces={typedBefore}
              />
            )}
            {typedEdited && (typed || typedBefore || name === "press_keys") && (
              <div className="w-full py-1 text-[12px] font-medium text-amber-ink">
                {typed || typedBefore
                  ? "Chữ trên có thể không đúng hẳn: skyhand còn nhấn phím sửa hoặc di chuyển con trỏ."
                  : "Ô đang nhập có thể có chữ không hiện ở đây: skyhand đã nhấn phím sửa hoặc di chuyển con trỏ."}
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
          <Countdown click={points !== null} />
        ) : (
          <HowToAnswer
            mic={mic}
            voice={voice && mic}
            repeat={repeat}
            phrase={ready ? `cho phép ${code}` : null}
            missing={look === "failed"}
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
            <Button variant="primary" disabled={!awake || !ready} onClick={() => answer(id, true)}>
              Cho phép
            </Button>
          </div>
          <p className="mt-3 shrink-0 text-balance text-center text-[12px] text-ink-2">
            {points
              ? `Bấm nút thì có ${DELAY_S} giây để đưa cửa sổ cần bấm ra trước, nếu nó đang bị che.`
              : `Bấm nút thì có ${DELAY_S} giây để quay lại cửa sổ cần thao tác.`}{" "}
            Sau 30 giây không trả lời là từ chối.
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
  /** The target cannot be shown, so nothing can approve. */
  missing: boolean;
}

function HowToAnswer({ mic, voice, repeat, phrase, missing }: HowToAnswerProps) {
  if (missing) {
    return (
      <p className="px-1 text-[13px] text-ink-2">
        Chưa thấy chỗ sắp bấm thì không duyệt được. Hãy từ chối rồi bảo skyhand làm lại.
      </p>
    );
  }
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

function Typed({ title, pieces }: { title: string; pieces: string[] }) {
  return (
    <div className="w-full py-1">
      <dt className="text-[12px] text-ink-2">{title}</dt>
      {pieces.map((text, i) => (
        <dd
          key={i}
          className="mt-0.5 whitespace-break-spaces font-mono leading-[1.55] text-ink [overflow-wrap:anywhere]"
        >
          <Value value={text} />
        </dd>
      ))}
    </div>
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

function Countdown({ click }: { click: boolean }) {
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
        <strong className="block text-[15px] font-semibold">
          {click ? "Để lộ chỗ sắp bấm" : "Bấm vào cửa sổ cần thao tác"}
        </strong>
        {left === 0
          ? "Đang thực hiện…"
          : click
            ? "Nếu bị che, hãy đưa cửa sổ đó ra trước. Không bị che thì cứ để yên. Bảng này sẽ tự ẩn trước khi bấm. Chỗ đó khác trong hình thì skyhand không bấm."
            : "Phím sẽ được gửi tới cửa sổ đang chọn khi đếm xong."}
      </p>
    </div>
  );
}
