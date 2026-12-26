import clsx from "clsx";
import {
  AppWindow,
  ArrowUpDown,
  Check,
  CircleHelp,
  Command,
  Keyboard,
  Monitor,
  MousePointer2,
  MousePointerClick,
  Move,
  X,
} from "lucide-react";
import * as m from "motion/react-m";
import { memo } from "react";
import { actionLabel, asText, coordinates, errorText } from "../lib/describe";
import { useStickToBottom } from "../lib/hooks";
import { useText } from "../lib/language";
import type { Action } from "../lib/store";
import { VisibleText } from "./VisibleText";

const ICONS = new Map([
  ["move", MousePointer2],
  ["click", MousePointerClick],
  ["drag", Move],
  ["scroll", ArrowUpDown],
  ["type_text", Keyboard],
  ["press_keys", Command],
  ["open_app", AppWindow],
  ["switch_screen", Monitor],
]);

export function ActionFeed({ actions }: { actions: Action[] }) {
  const t = useText();
  const { ref, onScroll } = useStickToBottom<HTMLDivElement>(actions);
  return (
    <div
      ref={ref}
      onScroll={onScroll}
      tabIndex={0}
      role="group"
      aria-label={t.feed.label}
      className="scroller flex flex-1 flex-col px-2 py-2"
    >
      {actions.length === 0 ? (
        <p className="m-auto max-w-[200px] text-center text-[13px] text-ink-2">
          {t.feed.empty}
        </p>
      ) : (
        <ul aria-label={t.activity}>
          {actions.map((action) => (
            <ActionItem key={`${action.id} ${action.at}`} action={action} />
          ))}
        </ul>
      )}
    </div>
  );
}

interface ItemProps {
  action: Action;
  /** All of the typed text, for reading back; the live list keeps it short. */
  full?: boolean;
}

export const ActionItem = memo(function ActionItem({ action, full }: ItemProps) {
  const t = useText();
  const { name, args, result, at } = action;
  const Icon = ICONS.get(name) ?? CircleHelp;
  const failed = "error" in result;
  const where = coordinates(args);
  return (
    <m.li
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      className="flex gap-2.5 rounded-xl px-2 py-2 text-[13px]"
    >
      <span
        className={clsx(
          "grid size-7 shrink-0 place-items-center rounded-lg",
          failed ? "bg-stop-soft text-stop-ink" : "bg-well text-ink",
        )}
      >
        <Icon className="size-[15px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink">{actionLabel(name, args)}</span>
        {where && <span className="block text-[12px] tabular-nums text-ink-2">{where}</span>}
        {typeof args.text === "string" && (
          <span
            className={clsx(
              "text-[12px] text-ink-2 [overflow-wrap:anywhere]",
              full ? "block" : "line-clamp-2",
            )}
          >
            <VisibleText text={args.text} />
          </span>
        )}
        {Array.isArray(args.keys) && (
          <span className="block truncate text-[12px] text-ink-2">
            <VisibleText text={args.keys.map(asText).join(" + ")} />
          </span>
        )}
        {name === "open_app" && typeof args.name === "string" && (
          <span className="block truncate text-[12px] text-ink-2">
            <VisibleText text={args.name} />
          </span>
        )}
        {name === "open_app" && !failed && result.window !== "active" && (
          <span className="block text-[12px] text-ink-2">{t.feed.noWindow}</span>
        )}
        {failed && (
          <span className="block text-[12px] text-stop-ink [overflow-wrap:anywhere]">
            {errorText(result.error)}
          </span>
        )}
      </span>
      <span className="flex h-5 shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-ink-2">
        {new Date(at).toLocaleTimeString(t.locale, { hourCycle: "h23" })}
        {failed ? (
          <X className="size-3.5 text-stop-ink" strokeWidth={2.5} aria-label={t.feed.failed} />
        ) : (
          <Check className="size-3.5 text-ok-ink" strokeWidth={2.5} aria-hidden />
        )}
        {!failed && <span className="sr-only">{t.feed.done}</span>}
      </span>
    </m.li>
  );
});
