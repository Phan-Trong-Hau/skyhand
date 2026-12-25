/** Vietnamese words for the model's tools. Arguments are unchecked model output. */

type Args = Record<string, unknown>;

const LABELS = new Map([
  ["move", "Di chuột"],
  ["drag", "Kéo thả"],
  ["type_text", "Gõ chữ"],
  ["press_keys", "Nhấn phím"],
]);
const BUTTONS = new Map<unknown, string>([
  ["right", " phải"],
  ["middle", " giữa"],
]);

export const LIMIT_ERROR = "action limit reached, ask the user";

const ERRORS = new Map([
  ["control is off", "Điều khiển đang tắt"],
  ["user did not approve", "Bạn chưa cho phép"],
  ["stopped", "Đã dừng"],
  ["busy", "Đang bận, thao tác bị bỏ qua"],
  ["blocked key combination", "Tổ hợp phím bị chặn"],
  [
    "not clicked: the screen changed there since you last saw it; look at this picture",
    "Chưa bấm: chỗ đó trên màn hình vừa thay đổi",
  ],
  ["not clicked: no current picture of the screen, try again", "Chưa bấm: chưa có hình màn hình mới"],
  [LIMIT_ERROR, "Hết lượt thao tác"],
]);

/**
 * A value from the model or the history file as text. Never String() or join()
 * on one: an object with its own "toString" throws, and takes the page with it.
 */
export function asText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function actionLabel(name: string, args: Args): string {
  if (name === "click") {
    const button = BUTTONS.get(args.button);
    const verb = args.count === 2 ? "Bấm đúp" : "Bấm";
    if (button) return `${verb} chuột${button}`;
    return args.count === 2 ? verb : `${verb} chuột`;
  }
  if (name === "scroll") return Number(asText(args.dy)) < 0 ? "Cuộn lên" : "Cuộn xuống";
  return LABELS.get(name) ?? name;
}

/** The points of the screen that a click or drag presses, in the order it does. */
export function targets(name: string, { x, y, x1, y1, x2, y2 }: Args): [number, number][] {
  const points = name === "click" ? [[x, y]] : name === "drag" ? [[x1, y1], [x2, y2]] : [];
  return points.filter((point): point is [number, number] =>
    point.every((value) => typeof value === "number"),
  );
}

export function coordinates({ x, y, x1, y1, x2, y2 }: Args): string | null {
  const numbers = (...values: unknown[]) => values.every((value) => typeof value === "number");
  if (numbers(x, y)) return `${x}, ${y}`;
  if (numbers(x1, y1, x2, y2)) return `${x1}, ${y1} → ${x2}, ${y2}`;
  return null;
}

export function errorText(error: string): string {
  return ERRORS.get(error) ?? error;
}

const CONTROL_BY = new Map([
  ["button", "bấm nút dừng"],
  ["switch", "bấm công tắc"],
  ["start", "tự bật khi bắt đầu phiên"],
  ["esc", "phím Esc trong cửa sổ skyhand"],
  ["monitor", "có thêm màn hình"],
  ["level", "đổi mức quyền"],
  ["word", "nói hoặc gõ “dừng”"],
  ["overlay", "nút STOP trên màn hình"],
  ["shortcut", "phím tắt hoặc biểu tượng trên khay"],
]);

/** What turned control on or off, from the history. */
export function controlReason(by: string): string {
  return CONTROL_BY.get(by) ?? "trang skyhand";
}

/** What to do about a session error, when we know. */
export function errorHint(detail: string): string | null {
  if (detail.includes("RESOURCE_EXHAUSTED"))
    return "Đã hết hạn mức miễn phí của Gemini. Hãy thử lại sau.";
  if (/API key|PERMISSION_DENIED|UNAUTHENTICATED/.test(detail))
    return "Gemini từ chối khoá API. Trong ứng dụng, chọn “Đổi khoá API…” ở biểu tượng trên khay. Khi chạy từ mã nguồn, sửa GEMINI_API_KEY trong .env.";
  if (detail.includes("NOT_FOUND")) return "Không tìm thấy model. Hãy kiểm tra GEMINI_MODEL.";
  return null;
}
