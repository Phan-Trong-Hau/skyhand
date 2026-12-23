import { Switch as Radix } from "radix-ui";
import type { ComponentProps } from "react";

/** The macOS switch, in amber: here "on" is something to be aware of. */
export function Switch(props: ComponentProps<typeof Radix.Root>) {
  return (
    <Radix.Root
      className="group relative h-[26px] w-[44px] shrink-0 rounded-full bg-track shadow-[inset_0_0_0_.5px_var(--hairline)] disabled:opacity-50"
      {...props}
    >
      <span className="absolute inset-0 rounded-full bg-amber opacity-0 transition-opacity duration-200 ease-spring group-data-[state=checked]:opacity-100" />
      <Radix.Thumb className="absolute left-0.5 top-0.5 size-[22px] rounded-full bg-white shadow-[0_1px_1px_rgb(0_0_0/.12),0_2px_6px_rgb(0_0_0/.22)] transition-transform duration-350 ease-spring data-[state=checked]:translate-x-[18px]" />
    </Radix.Root>
  );
}
