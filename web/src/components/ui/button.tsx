import clsx from "clsx";
import type { ComponentProps } from "react";

const VARIANTS = {
  primary: "bg-primary text-primary-on shadow-control hover:brightness-110",
  neutral: "bg-control text-ink shadow-control hover:bg-control-hover",
  danger: "bg-stop text-stop-on shadow-control hover:brightness-110",
  dangerQuiet: "bg-stop-soft text-stop-ink hover:brightness-95",
};

interface Props extends ComponentProps<"button"> {
  variant?: keyof typeof VARIANTS;
}

export function Button({ variant = "neutral", className, ...props }: Props) {
  return (
    <button
      type="button"
      className={clsx(
        "press inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5",
        "text-[14px] font-semibold disabled:bg-well disabled:text-ink-3 disabled:shadow-none",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
