import { Zap } from "lucide-react";
import { type RefObject, useEffect } from "react";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

interface Props {
  open: boolean;
  /** Whether opening it turned control off. */
  disarmed: boolean;
  close: () => void;
  confirm: () => void;
}

/** The warning before clicks go unasked. */
export function ModeSheet({ open, ...props }: Props) {
  return (
    <Sheet open={open} labelledBy="mode-title" describedBy="mode-text">
      {(sheet) => <Warning {...props} sheet={sheet} />}
    </Sheet>
  );
}

type WarningProps = Omit<Props, "open"> & { sheet: RefObject<HTMLDivElement | null> };

function Warning({ disarmed, close, confirm, sheet }: WarningProps) {
  useEffect(() => sheet.current?.focus({ preventScroll: true }), [sheet]);
  return (
    <>
      <div className="flex shrink-0 items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-amber text-amber-on">
          <Zap className="size-[22px]" aria-hidden />
        </span>
        <h2 id="mode-title" className="title-2 font-semibold text-ink">
          Chuyển sang chế độ Nhanh?
        </h2>
      </div>
      <div id="mode-text" className="mt-4 shrink-0 text-pretty text-[13px] text-ink-2">
        <p className="rounded-2xl bg-amber-soft px-4 py-3.5 text-amber-ink">
          <strong className="block text-[15px] font-semibold">
            skyhand sẽ bấm chuột mà không hỏi bạn
          </strong>
          Kéo thả, phím cách, phím menu và Alt cộng chữ hay số cũng vậy. Nó có thể bấm nhầm, hoặc bị chữ trên màn hình lừa bấm “Gửi”,
          “Xoá” hay “Thanh toán”.
        </p>
        <p className="mt-3 px-1">
          Hãy ngồi trước máy và nhìn màn hình khi dùng. Enter và các phím rủi ro khác vẫn hỏi. Phiên
          sau tự về An toàn.
        </p>
        {disarmed && (
          <p className="mt-2 px-1 font-medium text-ink">
            Điều khiển đã tắt để đổi chế độ. Đổi xong hãy bật lại.
          </p>
        )}
      </div>
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>Giữ An toàn</Button>
        <Button onClick={confirm} className="px-3">
          Chuyển sang Nhanh
        </Button>
      </div>
    </>
  );
}
