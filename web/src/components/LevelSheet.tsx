import clsx from "clsx";
import { ShieldCheck } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { type Level, LEVELS, levelOf, raises } from "../lib/level";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

/** The server takes a higher level only 2 s after the last action. */
export const SETTLE_MS = 2300;

interface Props {
  open: boolean;
  level: Level;
  /** Whether opening it turned control off, which comes back afterwards. */
  paused: boolean;
  close: () => void;
  choose: (level: Level) => void;
}

/** Choosing what skyhand may do without asking. */
export function LevelSheet({ open, ...props }: Props) {
  return (
    <Sheet open={open} labelledBy="level-title" describedBy="level-text">
      {(sheet) => <Choice {...props} sheet={sheet} />}
    </Sheet>
  );
}

type ChoiceProps = Omit<Props, "open"> & { sheet: RefObject<HTMLDivElement | null> };

function Choice({ level, paused, close, choose, sheet }: ChoiceProps) {
  const [picked, setPicked] = useState(level);
  const [settled, setSettled] = useState(!paused);
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [sheet]);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-well text-ink">
          <ShieldCheck className="size-[22px]" aria-hidden />
        </span>
        <h2 id="level-title" className="title-2 font-semibold text-ink">
          skyhand hỏi bạn khi nào?
        </h2>
      </div>
      <div
        role="radiogroup"
        aria-labelledby="level-title"
        className="mt-4 flex shrink-0 flex-col gap-1.5"
      >
        {LEVELS.map(({ id, name, text }) => (
          <label
            key={id}
            className={clsx(
              "flex cursor-pointer gap-3 rounded-2xl px-4 py-3 text-[13px] has-focus-visible:outline-3 has-focus-visible:outline-accent",
              id === picked ? "bg-well" : "hover:bg-well",
            )}
          >
            <input
              type="radio"
              name="level"
              checked={id === picked}
              onChange={() => setPicked(id)}
              className="mt-0.5 size-4 shrink-0 accent-accent outline-none"
            />
            <span>
              <span className="block text-[15px] font-semibold text-ink">{name}</span>
              <span className="block text-pretty text-ink-2">{text}</span>
            </span>
          </label>
        ))}
      </div>
      <div id="level-text" className="shrink-0 text-pretty text-[13px]">
        {picked === "full" && level !== "full" && (
          <p className="mt-3 rounded-2xl bg-amber-soft px-4 py-3 text-amber-ink">
            skyhand có thể tự gửi, xoá hay thanh toán, và có lỗi thì có khi không lấy lại được. Dừng
            bằng STOP, Esc hoặc nói “dừng”.
          </p>
        )}
        {paused && <p className="mt-3 px-1 text-ink-2">Điều khiển tạm dừng trong lúc bạn chọn.</p>}
      </div>
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>Giữ nguyên</Button>
        <Button
          variant="primary"
          disabled={raises(level, picked) && !settled}
          onClick={() => (picked === level ? close() : choose(picked))}
          className="px-3"
        >
          Dùng “{levelOf(picked).name}”
        </Button>
      </div>
    </>
  );
}
