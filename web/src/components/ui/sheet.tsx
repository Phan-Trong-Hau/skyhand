import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

interface Props {
  /** Ids of the elements that name and describe it. */
  labelledBy: string;
  describedBy: string;
  /** Gets the sheet itself, to focus: never a button, so a stray Space or Enter does nothing. */
  children: (sheet: RefObject<HTMLDivElement | null>) => ReactNode;
}

/** A question over the page. The dock with STOP stays above it. */
export function Sheet({ open, ...props }: Props & { open: boolean }) {
  return <AnimatePresence>{open && <Open key="sheet" {...props} />}</AnimatePresence>;
}

function Open({ labelledBy, describedBy, children }: Props) {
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
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        initial={{ opacity: 0, y: -40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -24, scale: 0.98 }}
        className="sheet relative my-auto flex max-h-full w-full max-w-[460px] flex-col overflow-y-auto rounded-[26px] p-5 outline-none"
      >
        {children(sheet)}
      </m.div>
    </div>
  );
}
