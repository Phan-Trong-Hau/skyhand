import clsx from "clsx";
import { KeyRound } from "lucide-react";
import { type FormEvent, type RefObject, useEffect, useState } from "react";
import { type Hearing, HEARING, readHearing, writeHearing } from "../lib/hearing";
import { changeLanguage, type Language, LANGUAGES, useLanguage, useText } from "../lib/language";
import { IDLE_MINUTES, readIdle, writeIdle } from "../lib/idle";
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
  const t = useText();
  useEffect(() => sheet.current?.focus({ preventScroll: true }), [sheet]);
  return (
    <>
      <Title>{t.key.needed}</Title>
      <p id="settings-text" className="mt-4 text-pretty text-[14px] text-ink-2">
        {t.key.neededText}
      </p>
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>{t.key.later}</Button>
        <Button variant="primary" onClick={proceed} className="px-3">
          {t.key.openSettings}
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
  const t = useText();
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
      <Title>{t.settings}</Title>
      <Languages locked={state?.locked ?? false} changed={() => setResult(null)} />
      <HearingChoice locked={state?.locked ?? true} />
      <IdleTime locked={state?.locked ?? true} />
      <div id="settings-text" className="mt-4 shrink-0 text-pretty text-[13px] text-ink-2">
        <p className="text-[15px] font-semibold text-ink">{t.key.title}</p>
        <p role="status">{!state ? t.key.asking : state.set ? t.key.set : t.key.unset}</p>
        <p className="mt-2">
          {t.key.where[0]}
          <span className="select-text font-medium text-ink">aistudio.google.com/apikey</span>
          {t.key.where[1]}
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
          aria-label={state.set ? t.key.labelNew : t.key.label}
          aria-describedby="settings-problem"
          aria-invalid={Boolean(result?.problem)}
          autoComplete="off"
          spellCheck={false}
          placeholder={state.set ? t.key.pasteNew : t.key.paste}
          className="mt-3 h-11 w-full shrink-0 select-text rounded-[14px] bg-well px-3.5 text-[14px] text-ink shadow-[inset_0_0_0_.5px_var(--hairline)] outline-none placeholder:text-ink-2 focus-visible:outline-3 focus-visible:outline-accent/70"
        />
      )}
      {state?.locked && (
        <p className="mt-3 shrink-0 rounded-2xl bg-amber-soft px-4 py-3 text-pretty text-[13px] text-amber-ink">
          {t.key.locked}
        </p>
      )}
      <p id="settings-problem" role="alert" className="mt-2 shrink-0 px-1 text-[13px] text-stop-ink">
        {result?.problem}
      </p>
      {result && !result.problem && (
        <p role="status" className="shrink-0 px-1 text-[13px] text-ink">
          {t.key.saved}
        </p>
      )}
      <div className="mt-3 grid shrink-0 grid-cols-2 gap-2.5">
        <Button onClick={close}>{t.key.close}</Button>
        <Button type="submit" variant="primary" disabled={!editable || saving || !key.trim()} className="px-3">
          {state?.set ? t.key.replace : t.key.save}
        </Button>
      </div>
    </form>
  );
}

/** The server takes no other language during a session: it is also the one it hears approval in. */
function Languages({ locked, changed }: { locked: boolean; changed: () => void }) {
  const t = useText().language;
  const current = useLanguage();
  const [problem, setProblem] = useState<string | null>(null);
  const change = async (wanted: Language) => {
    const problem = await changeLanguage(wanted);
    setProblem(problem);
    if (!problem) changed(); // what the sheet said was in the old one
  };
  return (
    <div className="mb-1 mt-4 shrink-0 text-[13px] text-ink-2">
      <p id="settings-language" className="text-[15px] font-semibold text-ink">
        {t.title}
      </p>
      <div
        role="radiogroup"
        aria-labelledby="settings-language"
        aria-describedby="settings-language-note"
        className="mt-1.5 grid grid-cols-2 gap-1.5"
      >
        {LANGUAGES.map(({ id, name }) => (
          <label
            key={id}
            lang={id}
            className={clsx(
              "flex h-11 cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 text-[14px] font-medium text-ink has-disabled:cursor-default has-disabled:text-ink-2 has-focus-visible:outline-3 has-focus-visible:outline-accent",
              id === current ? "bg-well" : "not-has-disabled:hover:bg-well",
            )}
          >
            <input
              type="radio"
              name="language"
              checked={id === current}
              disabled={locked}
              onChange={() => void change(id)}
              className="size-4 shrink-0 accent-accent outline-none"
            />
            {name}
          </label>
        ))}
      </div>
      <p id="settings-language-note" role="status" className={clsx("px-1", problem && "text-stop-ink")}>
        {locked ? t.locked : problem}
      </p>
    </div>
  );
}

/** Each language by its own name, as above. */
function HearingChoice({ locked }: { locked: boolean }) {
  const t = useText().hearing;
  const [hearing, setHearing] = useState<Hearing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let over = false;
    void readHearing().then((found) => !over && setHearing(found));
    return () => {
      over = true;
    };
  }, []);
  if (hearing === null) return null;
  const change = async (wanted: Hearing) => {
    const problem = await writeHearing(wanted);
    setProblem(problem);
    if (!problem) setHearing(wanted);
  };
  return (
    <div className="mt-4 shrink-0 text-[13px] text-ink-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="settings-hearing" className="text-[15px] font-semibold text-ink">
          {t.title}
        </label>
        <select
          id="settings-hearing"
          aria-describedby="settings-hearing-text settings-hearing-note"
          value={hearing}
          disabled={locked}
          onChange={(event) => void change(event.target.value as Hearing)}
          className="h-9 shrink-0 rounded-[14px] bg-well px-3 text-[14px] text-ink outline-none focus-visible:outline-3 focus-visible:outline-accent/70 disabled:text-ink-2"
        >
          {HEARING.map((id) => (
            <option key={id} value={id}>
              {LANGUAGES.find((known) => known.id === id)?.name ?? t.any}
            </option>
          ))}
        </select>
      </div>
      <p id="settings-hearing-text" className="mt-1 text-pretty">
        {t.text}
      </p>
      <p id="settings-hearing-note" role="status" className={clsx("px-1", problem && "text-stop-ink")}>
        {locked ? t.locked : problem}
      </p>
    </div>
  );
}

/** The server takes no other during a session: the model could turn it off. */
function IdleTime({ locked }: { locked: boolean }) {
  const t = useText().idle;
  const [minutes, setMinutes] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let over = false;
    void readIdle().then((found) => !over && setMinutes(found));
    return () => {
      over = true;
    };
  }, []);
  if (minutes === null) return null;
  const change = async (wanted: number) => {
    const problem = await writeIdle(wanted);
    setProblem(problem);
    if (!problem) setMinutes(wanted);
  };
  return (
    <div className="mt-4 shrink-0 text-[13px] text-ink-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="settings-idle" className="text-[15px] font-semibold text-ink">
          {t.title}
        </label>
        <select
          id="settings-idle"
          aria-describedby="settings-idle-text settings-idle-note"
          value={minutes}
          disabled={locked}
          onChange={(event) => void change(Number(event.target.value))}
          className="h-9 shrink-0 rounded-[14px] bg-well px-3 text-[14px] text-ink outline-none focus-visible:outline-3 focus-visible:outline-accent/70 disabled:text-ink-2"
        >
          {IDLE_MINUTES.map((count) => (
            <option key={count} value={count}>
              {count ? t.minutes(count) : t.never}
            </option>
          ))}
        </select>
      </div>
      <p id="settings-idle-text" className="mt-1 text-pretty">
        {t.text}
      </p>
      <p id="settings-idle-note" role="status" className={clsx("px-1", problem && "text-stop-ink")}>
        {locked ? t.locked : problem}
      </p>
    </div>
  );
}
