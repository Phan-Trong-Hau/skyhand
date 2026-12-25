import { KeyRound } from "lucide-react";
import { type FormEvent, type RefObject, useEffect, useState } from "react";
import { type KeyState, readKeyState, writeKey } from "../lib/key";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

const LOOK_MS = 1000;

interface Props {
  /** "needed": the user pressed Start without a key. */
  open: "needed" | "settings" | null;
  /** From the explanation on to the settings. */
  proceed: () => void;
  close: () => void;
  saved: () => void;
}

export function SettingsSheet({ open, ...props }: Props) {
  return (
    <Sheet open={open !== null} labelledBy="settings-title" describedBy="settings-text">
      {(sheet) => (open === "needed" ? <Needed {...props} sheet={sheet} /> : <Settings {...props} sheet={sheet} />)}
    </Sheet>
  );
}

type ContentProps = Omit<Props, "open"> & { sheet: RefObject<HTMLDivElement | null> };

function Title({ children }: { children: string }) {
  return (
    <div className="flex shrink-0 items-center gap-3.5">
      <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-well text-ink">
        <KeyRound className="size-[22px]" aria-hidden />
      </span>
      <h2 id="settings-title" className="title-2 font-semibold text-ink">
        {children}
      </h2>
    </div>
  );
}

function Needed({ proceed, close, sheet }: ContentProps) {
  useEffect(() => sheet.current?.focus({ preventScroll: true }), [sheet]);
  return (
    <>
      <Title>Cần khoá API Gemini</Title>
      <p id="settings-text" className="mt-4 text-pretty text-[14px] text-ink-2">
        skyhand dùng Gemini của Google để nghe và xem màn hình, nên cần một khoá API của bạn. Bạn chỉ phải
        thêm một lần.
      </p>
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>Để sau</Button>
        <Button variant="primary" onClick={proceed} className="px-3">
          Mở Cài đặt
        </Button>
      </div>
    </>
  );
}

/**
 * The model controls this window too. The server takes no key while there is a session, and
 * the field is not even there then: it goes, with what was typed, as soon as one begins.
 */
function Settings({ close, saved, sheet }: ContentProps) {
  const [state, setState] = useState<KeyState | null>(null);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ problem: string | null } | null>(null);
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    let over = false;
    const look = async () => {
      const found = await readKeyState();
      if (over) return;
      setState(found);
      if (!found || found.locked) setKey("");
    };
    void look();
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [sheet]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !key.trim()) return;
    setSaving(true);
    const problem = await writeKey(key.trim());
    setSaving(false);
    setKey("");
    setResult({ problem });
    if (problem) return;
    setState((old) => old && { ...old, set: true });
    saved();
  };
  const editable = state !== null && !state.locked;
  return (
    <form onSubmit={(event) => void save(event)} className="contents">
      <Title>Cài đặt</Title>
      <div id="settings-text" className="mt-4 shrink-0 text-pretty text-[13px] text-ink-2">
        <p className="text-[15px] font-semibold text-ink">Khoá API Gemini</p>
        <p role="status">{!state ? "Đang hỏi máy chủ…" : state.set ? "Đã có khoá." : "Chưa có khoá."}</p>
        <p className="mt-2">
          Tạo khoá tại <span className="select-text font-medium text-ink">aistudio.google.com/apikey</span>. Khoá chỉ được
          lưu trên máy này và không hiện lại ở đây.
        </p>
      </div>
      {editable && (
        <input
          type="password"
          value={key}
          onChange={(event) => {
            setKey(event.target.value);
            setResult(null);
          }}
          aria-label={state.set ? "Khoá API mới" : "Khoá API"}
          aria-describedby="settings-problem"
          aria-invalid={Boolean(result?.problem)}
          autoComplete="off"
          spellCheck={false}
          placeholder={state.set ? "Dán khoá mới để thay" : "Dán khoá vào đây"}
          className="mt-3 h-11 w-full shrink-0 select-text rounded-[14px] bg-well px-3.5 text-[14px] text-ink shadow-[inset_0_0_0_.5px_var(--hairline)] outline-none placeholder:text-ink-2 focus-visible:outline-3 focus-visible:outline-accent/70"
        />
      )}
      {state?.locked && (
        <p className="mt-3 shrink-0 rounded-2xl bg-amber-soft px-4 py-3 text-pretty text-[13px] text-amber-ink">
          Không đổi khoá được khi đang có phiên, để skyhand không tự đổi. Hãy bấm Kết thúc rồi đợi vài giây.
        </p>
      )}
      <p id="settings-problem" role="alert" className="mt-2 shrink-0 px-1 text-[13px] text-stop-ink">
        {result?.problem}
      </p>
      {result && !result.problem && (
        <p role="status" className="shrink-0 px-1 text-[13px] text-ink">
          Đã lưu. Phiên sau sẽ dùng khoá này.
        </p>
      )}
      <div className="mt-3 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>Đóng</Button>
        <Button type="submit" variant="primary" disabled={!editable || saving || !key.trim()} className="px-3">
          {state?.set ? "Thay khoá" : "Lưu khoá"}
        </Button>
      </div>
    </form>
  );
}
