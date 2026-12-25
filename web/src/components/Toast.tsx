import { TriangleAlert, X } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import type { AppState } from "../lib/store";

const UNSAVED =
  "Phiên này không được lưu vào lịch sử nữa. Hãy kiểm tra dung lượng ổ đĩa. Bạn vẫn dùng tiếp được.";

const NO_KEYS = "Không biết cửa sổ nào đang được chọn, nên skyhand không gõ phím. skyhand cần phiên Wayland.";
const NO_BUTTON =
  "Không hiện được nút STOP trên màn hình. Để dừng, hãy nói “dừng”, dùng biểu tượng trên khay hoặc nút STOP trong cửa sổ này.";

/**
 * Held back while a request is open: they must not cover what is being
 * approved. The layer is under the sheet's, for one that is still fading out.
 */
export function Toasts({ state }: { state: AppState }) {
  const { warning, failures, unsaved, keysRefused, stopMissing, refusal, armProblem, micProblem, speakerProblem, levelProblem, confirm } = state;
  const held = confirm !== null;
  return (
    <div
      role="alert"
      aria-atomic={false}
      className="pointer-events-none absolute inset-x-3 top-16 z-30 flex flex-col items-center gap-2 max-md:top-24"
    >
      <Toast text={warning} about={`${failures} ${warning}`} held={held} />
      <Toast text={unsaved ? UNSAVED : null} about={unsaved} held={held} />
      <Toast text={keysRefused ? NO_KEYS : null} about={keysRefused} held={held} />
      <Toast text={stopMissing ? NO_BUTTON : null} about={stopMissing} held={held} />
      <Toast text={armProblem?.text} about={armProblem} held={held} />
      <Toast text={micProblem?.text} about={micProblem} held={held} />
      <Toast text={speakerProblem?.text} about={speakerProblem} held={held} />
      <Toast text={levelProblem?.text} about={levelProblem} held={held} />
      <Toast text={refusal?.text} about={refusal} held={held} />
    </div>
  );
}

interface ToastProps {
  text: string | null | undefined;
  /** What it is about: once closed, it opens again only for something else. */
  about: unknown;
  held: boolean;
}

function Toast({ text, about, held }: ToastProps) {
  const [shown, setShown] = useState({ about, count: 0, closed: false });
  if (shown.about !== about) setShown({ about, count: shown.count + 1, closed: false });
  const close = () => setShown({ ...shown, closed: true });
  return (
    <AnimatePresence>
      {text && !shown.closed && !held && <Message key={shown.count} text={text} close={close} />}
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
