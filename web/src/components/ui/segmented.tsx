import clsx from "clsx";
import { Tabs } from "radix-ui";
import { type ReactNode, useState } from "react";

interface Props {
  label: string;
  tabs: { name: string; content: ReactNode }[];
}

/** A macOS segmented control and the panels it switches between. */
export function Segmented({ label, tabs }: Props) {
  const [current, setCurrent] = useState(tabs[0]!.name);
  const index = tabs.findIndex(({ name }) => name === current);
  const width = `${100 / tabs.length}%`;
  return (
    <Tabs.Root
      value={current}
      onValueChange={setCurrent}
      className="flex min-h-0 flex-1 flex-col"
    >
      <Tabs.List aria-label={label} className="mx-3 mt-3 flex rounded-[10px] bg-track p-0.5">
        <span className="relative flex flex-1">
          <span
            className="absolute inset-y-0 left-0 rounded-lg bg-raised shadow-control transition-transform duration-350 ease-spring"
            style={{ width, transform: `translateX(${index * 100}%)` }}
          />
          {tabs.map(({ name }) => (
            <Tabs.Trigger
              key={name}
              value={name}
              className={clsx(
                "relative h-7 flex-1 rounded-lg text-[13px]",
                name === current ? "font-semibold text-ink" : "font-medium text-ink-2",
              )}
            >
              {name}
            </Tabs.Trigger>
          ))}
        </span>
      </Tabs.List>
      {tabs.map(({ name, content }) => (
        <Tabs.Content key={name} value={name} className="flex min-h-0 flex-1 flex-col">
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
