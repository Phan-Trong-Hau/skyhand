import { visible } from "../lib/visible";

/** Text from the model, with hidden characters marked and shown in stored order. */
export function VisibleText({ text }: { text: string }) {
  return (
    <bdo dir="ltr">
      {visible(text).map((part, i) =>
        part.hidden ? (
          <mark
            key={i}
            className="mx-px rounded-[4px] bg-amber px-1 font-mono text-[.82em] font-semibold text-amber-on"
          >
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </bdo>
  );
}
