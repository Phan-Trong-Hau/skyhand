import { Hand, Mic, MicOff } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { type RefObject, useEffect, useRef, useState } from "react";
import { actionLabel } from "../lib/describe";
import type { Confirm } from "../lib/store";
import { Button } from "./ui/button";
import { VisibleText } from "./VisibleText";

const WAKE_MS = 1000; // a click meant for the previous request must not land here
const DELAY_S = 3; // the server's, after our click

interface Props {
  confirm: Confirm | null;
  answer: (id: string, allow: boolean) => void;
}

export function ConfirmSheet({ confirm, answer }: Props) {
  return (
    <AnimatePresence>
      {confirm && <Sheet key="sheet" confirm={confirm} answer={answer} />}
    </AnimatePresence>
  );
}

function Sheet({ confirm, answer }: { confirm: Confirm } & Pick<Props, "answer">) {
  const present = useIsPresent();
  const sheet = useRef<HTMLDivElement>(null);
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
        aria-describedby="confirm-args"
        tabIndex={-1}
        initial={{ opacity: 0, y: -40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -24, scale: 0.98 }}
        className="sheet relative my-auto flex max-h-full w-full max-w-[460px] flex-col rounded-[26px] p-5 outline-none"
      >
        {/* Keyed, so that nothing of one request carries over to the next. */}
        <Request key={confirm.id} confirm={confirm} answer={answer} sheet={sheet} />
      </m.div>
    </div>
  );
}

function Request({
  confirm: { id, name, args, code, voice, decision },
  answer,
  sheet,
}: { confirm: Confirm; sheet: RefObject<HTMLDivElement | null> } & Pick<Props, "answer">) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    // The sheet itself, never a button: a stray Space or Enter does nothing.
    sheet.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setAwake(true), WAKE_MS);
    return () => clearTimeout(timer);
  }, [sheet]);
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
          <p className="truncate text-[13px] text-ink-2">
            {label !== name && `${label} · `}
            <code className="font-mono text-[12px]">
              <VisibleText text={name} />
            </code>
          </p>
        </div>
      </div>

      <dl
        id="confirm-args"
        tabIndex={0}
        className="mt-4 min-h-[64px] select-text overflow-y-auto rounded-2xl bg-well px-4 py-3 text-[13px]"
      >
        {Object.entries(args).map(([key, value]) => (
          <div key={key} className="py-1">
            <dt className="flex justify-between gap-3 text-[12px] text-ink-2">
              <VisibleText text={key} />
              {typeof value === "string" && <span>{value.length} ký tự</span>}
            </dt>
            <dd className="mt-0.5 whitespace-pre-wrap font-mono leading-[1.55] text-ink [overflow-wrap:anywhere]">
              <Value value={value} />
            </dd>
          </div>
        ))}
        {Object.keys(args).length === 0 && <p className="text-ink-2">Không có tham số.</p>}
      </dl>

      {decision === "countdown" ? (
        <Countdown cancel={() => answer(id, false)} />
      ) : (
        <>
          {voice ? (
            <p className="mt-4 flex shrink-0 items-center gap-3 px-1 text-[13px] text-ink-2">
              <Mic className="size-[18px] shrink-0 text-accent-ink" aria-hidden />
              <span>
                <strong className="block text-[17px] font-semibold tracking-[-.01em] text-ink">
                  Nói “cho phép {code}”
                </strong>
                rồi im lặng một chút, hoặc nói “không” để từ chối.
              </span>
            </p>
          ) : (
            <p className="mt-4 flex shrink-0 items-center gap-3 px-1 text-[13px] text-ink-2">
              <MicOff className="size-[18px] shrink-0" aria-hidden />
              Không duyệt bằng giọng nói được nữa. Chỉ nút bên dưới mới cho phép được.
            </p>
          )}
          <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
            <Button onClick={() => answer(id, false)}>Từ chối</Button>
            <Button variant="primary" disabled={!awake} onClick={() => answer(id, true)}>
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

function Countdown({ cancel }: { cancel: () => void }) {
  const [left, setLeft] = useState(DELAY_S);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <div className="mt-4 flex shrink-0 items-center gap-4 rounded-2xl bg-amber-soft px-4 py-3.5 text-amber-ink">
        <m.span
          key={left}
          role="timer"
          initial={{ opacity: 0, scale: 1.4 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-9 text-center text-[40px] font-semibold leading-none tabular-nums"
        >
          {left}
        </m.span>
        <p role="status" className="text-pretty text-[13px]">
          <strong className="block text-[15px] font-semibold">Bấm vào cửa sổ cần thao tác</strong>
          {left > 0 ? "Phím sẽ được gửi tới cửa sổ đang chọn khi đếm xong." : "Đang thực hiện…"}
        </p>
      </div>
      <Button onClick={cancel} className="mt-3 shrink-0">
        Huỷ và tắt điều khiển
      </Button>
    </>
  );
}
