import { Info, Mic, Monitor, MousePointer2 } from "lucide-react";
import * as m from "motion/react-m";
import type { ReactNode } from "react";
import type { Level } from "../lib/level";

const STEPS: { icon: typeof Mic; title: string; text: ReactNode }[] = [
  {
    icon: Mic,
    title: "Cho phép micro",
    text: "skyhand nghe bạn nói và trả lời bằng giọng nói. Không có micro thì vẫn gõ được.",
  },
  {
    icon: Monitor,
    title: "Chia sẻ màn hình",
    text: (
      <>
        Chọn <strong className="font-semibold text-ink">toàn màn hình</strong>, không chọn cửa sổ
        hay tab.
      </>
    ),
  },
  {
    icon: MousePointer2,
    title: "Bật điều khiển",
    text: "Tắt thì skyhand chỉ xem và trả lời. Khi nào nó hỏi bạn: chọn ở góc trên bên phải.",
  },
];

const SERVED = {
  title: "Để skyhand xem màn hình",
  text: "Trong lúc có phiên, hình toàn màn hình được gửi tới Google. skyhand không hỏi lại mỗi lần.",
};

const FULL = "Ở mức Toàn quyền, điều khiển tự bật và skyhand không hỏi. Đổi mức ở góc trên bên phải.";

export function OnboardingCard({ level, served }: { level: Level | null; served: boolean }) {
  const steps = STEPS.map((step) => (served && step.icon === Monitor ? { ...step, ...SERVED } : step));
  return (
    <m.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="w-full max-w-[460px] px-4"
    >
      <h1 className="title-1 text-center font-semibold text-ink">Nói hoặc gõ để điều khiển máy tính</h1>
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
                <span className="block text-pretty text-[13px] text-ink-2">
                  {level === "full" && Icon === MousePointer2 ? FULL : text}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="flex gap-2.5 rounded-[14px] bg-well px-3 py-2.5 text-[12px] text-ink-2">
          <Info className="mt-px size-[15px] shrink-0" aria-hidden />
          <span>
            Với gói Gemini miễn phí, Google có thể dùng giọng nói, tin nhắn và hình màn hình của bạn
            để cải thiện sản phẩm. Hãy đóng những gì riêng tư trước khi bắt đầu.
          </span>
        </p>
      </div>
    </m.div>
  );
}
