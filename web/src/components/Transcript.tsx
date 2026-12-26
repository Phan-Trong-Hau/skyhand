import clsx from "clsx";
import { ArrowDown } from "lucide-react";
import * as m from "motion/react-m";
import { memo } from "react";
import { useStickToBottom } from "../lib/hooks";
import { useText } from "../lib/language";
import type { Line } from "../lib/store";

interface Props {
  lines: Line[];
  dropped: number;
  /** Whether the model's voice already says it. */
  spoken: boolean;
}

export function Transcript({ lines, dropped, spoken }: Props) {
  const t = useText();
  const { ref, pinned, onScroll, toBottom } = useStickToBottom<HTMLDivElement>(lines);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={ref}
        role="log"
        aria-label={t.conversation}
        aria-live={spoken ? "off" : "polite"}
        aria-busy={lines.some((line) => line.who === "model" && !line.done)}
        tabIndex={0}
        onScroll={onScroll}
        className="scroller flex flex-1 select-text flex-col gap-1.5 px-3 py-3"
      >
        {lines.length === 0 && (
          <p className="m-auto max-w-[220px] text-center text-[13px] text-ink-2">
            {t.transcript.empty}
          </p>
        )}
        {lines.map((line, i) => (
          <Bubble key={dropped + i} line={line} first={lines[i - 1]?.who !== line.who} />
        ))}
      </div>
      {!pinned && (
        <m.button
          type="button"
          onClick={toBottom}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass absolute inset-x-0 bottom-3 mx-auto flex h-8 w-fit items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          {t.transcript.toEnd}
        </m.button>
      )}
    </div>
  );
}

export const Bubble = memo(function Bubble({ line, first }: { line: Line; first: boolean }) {
  const t = useText();
  const mine = line.who === "user";
  return (
    <m.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={clsx(
        "w-fit max-w-[85%] shrink-0 whitespace-pre-wrap rounded-[17px] px-3.5 py-2 text-[14px] leading-[1.4] [overflow-wrap:anywhere]",
        mine
          ? "origin-bottom-right self-end rounded-br-[6px] bg-primary text-primary-on"
          : "origin-bottom-left self-start rounded-bl-[6px] bg-bubble text-ink",
        first && "mt-2 first:mt-0",
      )}
    >
      <span className="sr-only">{`${mine ? t.transcript.you : "Skyhand"}: `}</span>
      <span>{line.text}</span>
    </m.div>
  );
});
