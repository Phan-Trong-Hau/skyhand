import { TriangleAlert, X } from "lucide-react";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";

/** Shows the warning until it goes away or the user closes it. */
export function Toast({ warning }: { warning: string | null }) {
  const [closed, setClosed] = useState(false);
  const [previous, setPrevious] = useState(warning);
  if (previous !== warning) {
    setPrevious(warning);
    setClosed(false);
  }
  return (
    <div role="alert">
      <AnimatePresence>
        {warning && !closed && (
          <Message key={warning} text={warning} close={() => setClosed(true)} />
        )}
      </AnimatePresence>
    </div>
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
      className="sheet absolute inset-x-3 top-16 z-60 mx-auto flex w-fit max-w-[440px] items-center gap-3 rounded-[18px] py-2.5 pl-4 pr-2.5 text-[13px] text-ink max-md:top-24"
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
