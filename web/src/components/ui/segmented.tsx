import clsx from "clsx";
import { Tabs } from "radix-ui";
import { type ReactNode, useState } from "react";

interface Props {
  label: string;
  /** The names may change with the language; the ids do not. */
  tabs: { id: string; name: string; content: ReactNode }[];
  onChange?: (id: string) => void;
  /** Leaves only the panel, whose content has taken the whole place. */
  bare?: boolean;
}

/** A macOS segmented control and the panels it switches between. */
export function Segmented({ label, tabs, onChange, bare }: Props) {
  const [current, setCurrent] = useState(tabs[0]!.id);
  const index = tabs.findIndex(({ id }) => id === current);
  const width = `${100 / tabs.length}%`;
  return (
    <Tabs.Root
      value={current}
      onValueChange={(id) => {
        setCurrent(id);
        onChange?.(id);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Tabs.List aria-label={label} className={clsx("mx-3 mt-3 flex shrink-0 rounded-[10px] bg-track p-0.5", bare && "hidden")}>
        <span className="relative flex flex-1">
          <span
            className="absolute inset-y-0 left-0 rounded-lg bg-raised shadow-control transition-transform duration-350 ease-spring"
            style={{ width, transform: `translateX(${index * 100}%)` }}
          />
          {tabs.map(({ id, name }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={clsx(
                "relative h-7 flex-1 rounded-lg text-[13px]",
                id === current ? "font-semibold text-ink" : "font-medium text-ink-2",
              )}
            >
              {name}
            </Tabs.Trigger>
          ))}
        </span>
      </Tabs.List>
      {tabs.map(({ id, content }) => (
        <Tabs.Content key={id} value={id} className="flex min-h-0 flex-1 flex-col">
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
