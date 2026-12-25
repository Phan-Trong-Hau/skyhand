import { Info, Mic, Monitor, MousePointer2 } from "lucide-react";
import * as m from "motion/react-m";
import type { ReactNode } from "react";
import { useText } from "../lib/language";
import type { Level } from "../lib/level";

export function OnboardingCard({ level, served }: { level: Level | null; served: boolean }) {
  const t = useText().welcome;
  const [before, entire, after] = t.shareText;
  const share = (
    <>
      {before}
      <strong className="font-semibold text-ink">{entire}</strong>
      {after}
    </>
  );
  const steps: { icon: typeof Mic; title: string; text: ReactNode }[] = [
    { icon: Mic, title: t.mic, text: t.micText },
    served
      ? { icon: Monitor, title: t.served, text: t.servedText }
      : { icon: Monitor, title: t.share, text: share },
    {
      icon: MousePointer2,
      title: t.control,
      text: level === "full" ? t.controlFull : t.controlText,
    },
  ];
  return (
    <m.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="w-full max-w-[460px] px-4"
    >
      <h1 className="title-1 text-center font-semibold text-ink">{t.title}</h1>
      <div className="glass mt-6 rounded-[22px] p-2">
        <ol>
          {steps.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="relative flex items-center gap-3.5 px-3 py-3">
              {i > 0 && <span className="absolute left-[60px] right-3 top-0 h-hair bg-hairline" />}
              <span className="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-primary text-primary-on">
                <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
              </span>
              <span>
                <span className="block text-[14px] font-semibold text-ink">{title}</span>
                <span className="block text-pretty text-[13px] text-ink-2">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="flex gap-2.5 rounded-[14px] bg-well px-3 py-2.5 text-[12px] text-ink-2">
          <Info className="mt-px size-[15px] shrink-0" aria-hidden />
          <span>{t.privacy}</span>
        </p>
      </div>
    </m.div>
  );
}
