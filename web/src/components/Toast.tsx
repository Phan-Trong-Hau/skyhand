import { TriangleAlert, X } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import type { AppState } from "../lib/store";

const UNSAVED =
  "Phiên này không được lưu vào lịch sử nữa. Hãy kiểm tra dung lượng ổ đĩa. Bạn vẫn dùng tiếp được.";

type Props = Pick<AppState, "warning" | "unsaved" | "notice">;

export function Toasts({ warning, unsaved, notice }: Props) {
  return (
    <div
      role="alert"
      aria-atomic={false}
      className="pointer-events-none absolute inset-x-3 top-16 z-60 flex flex-col items-center gap-2 max-md:top-24"
    >
      <Toast text={warning} />
      <Toast text={unsaved ? UNSAVED : null} />
      <Toast text={notice} />
    </div>
  );
}

/** Shows the text until it goes away or the user closes it. */
function Toast({ text }: { text: string | null }) {
  const [closed, setClosed] = useState(false);
  const [previous, setPrevious] = useState(text);
  if (previous !== text) {
    setPrevious(text);
    setClosed(false);
  }
  return (
    <AnimatePresence>
      {text && !closed && <Message key={text} text={text} close={() => setClosed(true)} />}
    </AnimatePresence>
  );
}

function Message({ text, close }: { text: string; close: () => void }) {
  const present = useIsPresent();
  return (
    <m.div
      inert={!present}
      aria-hidden={!present}
      initial={{ opacity: 0, y: -20, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.97 }}
      className="sheet pointer-events-auto flex w-fit max-w-[440px] items-center gap-3 rounded-[18px] py-2.5 pl-4 pr-2.5 text-[13px] text-ink"
    >
      <TriangleAlert className="size-[18px] shrink-0 text-amber-ink" aria-hidden />
      <span className="text-balance">{text}</span>
      <button
        type="button"
        aria-label="Đóng thông báo"
        onClick={close}
        className="press grid size-7 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-well"
      >
        <X className="size-4" aria-hidden />
      </button>
    </m.div>
  );
}
