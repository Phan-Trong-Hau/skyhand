import clsx from "clsx";
import { ChevronLeft, ShieldCheck, ShieldX, Trash2, X } from "lucide-react";
import { useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { type ComponentProps, useEffect, useLayoutEffect, useRef, useState } from "react";
import { actionLabel, asText, controlReason } from "../lib/describe";
import { deleteSessions, type Entry, listSessions, readSession, type Summary } from "../lib/history";
import { useLoad } from "../lib/hooks";
import { useText } from "../lib/language";
import { ActionItem } from "./ActionFeed";
import { WAKE_MS } from "./ConfirmSheet";
import { Numbers } from "./Numbers";
import { TraceView } from "./TraceView";
import { Bubble } from "./Transcript";
import { Button } from "./ui/button";
import { Loading, Problem } from "./ui/loading";
import { Segmented } from "./ui/segmented";
import { VisibleText } from "./VisibleText";

interface Props {
  wide: boolean;
  /** The model may click, so nothing can be deleted. */
  armed: boolean;
  /** An approval request is open above; this is out of reach until it is answered. */
  held: boolean;
  close: () => void;
}

/** A question about deleting one session, or all of them. */
interface Question {
  id: number | null;
  /** The button that asked, to go back to. */
  from: HTMLElement;
}

const when = (time: number, locale: string) =>
  new Date(time).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

/**
 * The saved sessions, over the page but below the dock and the approval sheet:
 * STOP stays in reach, and the window's Escape both stops and closes this.
 */
export function HistoryPanel({ wide, armed, held, close }: Props) {
  const t = useText();
  const present = useIsPresent();
  const panel = useRef<HTMLDivElement>(null);
  // Read while rendering: the page behind goes inert, and loses focus, on commit.
  const [opener] = useState(() => document.activeElement);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    if (present) return;
    const focused = document.activeElement;
    const ours = focused === document.body || panel.current?.contains(focused);
    if (ours && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }, [present, opener]);

  const sessions = useLoad(listSessions);
  const [selected, setSelected] = useState<number | null>(null);
  const [numbers, setNumbers] = useState(false); // instead of the sessions
  const [question, setQuestion] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<number | null>(null); // the session last opened, to go back to

  const current = sessions.data?.find(({ id }) => id === selected) ?? null;
  const showList = wide || !current || numbers;
  const deleting = showList && !numbers; // it is about the list
  const any = !!sessions.data?.length;
  const deletable = any || !!sessions.error;

  const open = (id: number) => {
    last.current = id;
    setSelected(id);
    setQuestion(null);
    setFailure("");
  };
  const back = () => {
    setSelected(null);
    setQuestion(null);
  };
  // Only when coming back: the list is what has just appeared.
  useEffect(() => {
    if (selected === null) {
      list.current?.querySelector<HTMLElement>(`[data-id="${last.current}"]`)?.focus();
    }
  }, [selected]);

  const ask = (id: number | null, from: HTMLElement) => {
    setFailure("");
    setQuestion({ id, from });
  };
  const hold = () => panel.current?.focus({ preventScroll: true });
  const cancel = () => {
    question?.from.focus();
    if (document.activeElement !== question?.from) hold(); // it is gone or off
    setQuestion(null);
  };
  const remove = async () => {
    if (!question || busy) return;
    setBusy(true);
    try {
      await deleteSessions(question.id);
      last.current = null;
      setSelected(null);
    } catch (error) {
      setFailure(t.past.notDeleted((error as Error).message));
    }
    hold(); // the question is about to go
    sessions.reload();
    setQuestion(null);
    setBusy(false);
  };

  return (
    <div
      inert={held || !present}
      aria-hidden={!present}
      className="absolute inset-0 z-20 flex justify-center px-3 pb-[92px] pt-2 md:pt-0"
    >
      <m.div
        ref={panel}
        id="history"
        role="dialog"
        aria-labelledby="history-title"
        tabIndex={-1}
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        className="sheet flex min-h-0 w-full max-w-[920px] flex-col overflow-hidden rounded-[20px] outline-none"
      >
        <div className="flex shrink-0 items-center gap-2 px-3 py-2.5">
          {!showList && (
            <Small onClick={back} className="-mr-1 pl-2">
              <ChevronLeft className="size-4" aria-hidden />
              {t.past.list}
            </Small>
          )}
          <h2 id="history-title" className="title-2 pl-1 font-semibold text-ink">
            {t.history}
          </h2>
          <span className="flex-1" />
          {/* A file that cannot be read can still be deleted. */}
          {deleting && deletable && (
            <Small
              disabled={armed || busy}
              onClick={(event) => ask(null, event.currentTarget)}
              danger
            >
              {t.past.deleteAll}
            </Small>
          )}
          <Small onClick={close} aria-label={t.past.close} title={t.past.closeTitle} className="w-8 px-0!">
            <X className="size-4" aria-hidden />
          </Small>
        </div>

        <div role="status" className="shrink-0">
          {armed && deletable && !numbers && (
            <p className="mx-3 mb-2 rounded-[13px] bg-amber-soft px-3 py-2 text-[12px] text-amber-ink">
              {t.past.armed}
            </p>
          )}
        </div>
        {question && (
          <Ask
            key={question.id ?? "all"}
            all={question.id === null}
            disabled={armed || busy}
            yes={remove}
            no={cancel}
          />
        )}
        <Segmented
          label={t.numbers.views}
          bare={!showList}
          onChange={(id) => {
            setNumbers(id === "numbers");
            setQuestion(null);
            setFailure("");
          }}
          tabs={[
            {
              id: "sessions",
              name: t.past.sessions,
              content: (
                <>
                  <div role="status" className="shrink-0">
                    {failure && <p className="mx-4 mb-2 text-[13px] text-stop-ink">{failure}</p>}
                    {sessions.error && (
                      <Problem
                        text={sessions.error}
                        retry={() => {
                          hold(); // the button is about to go
                          sessions.retry();
                        }}
                      />
                    )}
                    {!sessions.data && !sessions.error && <Loading />}
                  </div>
                  {sessions.data?.length === 0 && (
                    <p className="m-auto max-w-[260px] px-4 pb-8 text-center text-[13px] text-ink-2">
                      {t.past.empty}
                    </p>
                  )}

                  {any && (
                    <div className={clsx("border-t-hair flex min-h-0 flex-1 border-hairline", showList && "mt-3")}>
                      {showList && (
                        <ul
                          ref={list}
                          aria-label={t.past.sessions}
                          className={clsx("scroller p-2", wide ? "w-[290px] shrink-0" : "flex-1")}
                        >
                          {sessions.data!.map((session) => (
                            <Row
                              key={session.id}
                              session={session}
                              current={session.id === selected}
                              open={open}
                            />
                          ))}
                        </ul>
                      )}
                      {current ? (
                        <Detail
                          key={current.id}
                          session={current}
                          alone={!wide}
                          disabled={armed || busy}
                          ask={(from) => ask(current.id, from)}
                        />
                      ) : (
                        wide && (
                          <p className="m-auto px-4 text-center text-[13px] text-ink-2">
                            {t.past.choose}
                          </p>
                        )
                      )}
                    </div>
                  )}
                </>
              ),
            },
            { id: "numbers", name: t.numbers.tab, content: <Numbers /> },
          ]}
        />
      </m.div>
    </div>
  );
}

interface RowProps {
  session: Summary;
  current: boolean;
  open: (id: number) => void;
}

function Row({ session: { id, startedAt, title, count }, current, open }: RowProps) {
  const t = useText();
  return (
    <li>
      <button
        type="button"
        data-id={id}
        aria-current={current || undefined}
        onClick={() => open(id)}
        className={clsx(
          "press block w-full rounded-xl px-3 py-2 text-left focus-visible:-outline-offset-3",
          current ? "bg-primary text-primary-on" : "text-ink hover:bg-well",
        )}
      >
        <span className="block truncate text-[13px] font-medium">
          {title ? <VisibleText text={title} /> : t.past.untitled}
        </span>
        <span
          className={clsx(
            "block text-[12px] tabular-nums",
            current ? "text-primary-on/85" : "text-ink-2",
          )}
        >
          {when(startedAt, t.locale)} · {t.past.items(count)}
        </span>
      </button>
    </li>
  );
}

interface DetailProps {
  session: Summary;
  /** Whether it has taken the place of the list, and so takes the focus. */
  alone: boolean;
  disabled: boolean;
  ask: (from: HTMLElement) => void;
}

function Detail({ session: { id, startedAt }, alone, disabled, ask }: DetailProps) {
  const t = useText();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (alone) heading.current?.focus({ preventScroll: true });
  }, []);
  const [load] = useState(() => () => readSession(id));
  const entries = useLoad(load);
  return (
    <div
      className={clsx("flex min-h-0 min-w-0 flex-1 flex-col", !alone && "border-l border-hairline")}
    >
      <div className="flex shrink-0 items-center gap-2 px-4 py-2">
        <h3
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 text-[13px] font-semibold tabular-nums text-ink"
        >
          {when(startedAt, t.locale)}
        </h3>
        <Small
          disabled={disabled}
          onClick={(event) => ask(event.currentTarget)}
          danger
        >
          <Trash2 className="size-3.5" aria-hidden />
          {t.past.deleteOne}
        </Small>
      </div>
      <div role="status">
        {entries.error && (
          <Problem
            text={entries.error}
            retry={() => {
              heading.current?.focus({ preventScroll: true });
              entries.retry();
            }}
          />
        )}
        {!entries.data && !entries.error && <Loading />}
      </div>
      <Segmented
        label={t.trace.views}
        tabs={[
          {
            id: "conversation",
            name: t.conversation,
            content: (
              <div
                role="group"
                aria-label={t.past.content}
                tabIndex={0}
                className="scroller flex flex-1 select-text flex-col gap-1.5 px-3 py-3"
              >
                {entries.data?.map((entry, i) => (
                  <Line key={i} entry={entry} first={entries.data![i - 1]?.kind !== entry.kind} />
                ))}
              </div>
            ),
          },
          { id: "trace", name: t.trace.tab, content: <TraceView id={id} entries={entries.data} /> },
        ]}
      />
    </div>
  );
}

function Line({ entry, first }: { entry: Entry; first: boolean }) {
  switch (entry.kind) {
    case "user":
    case "model":
      return <Bubble line={{ who: entry.kind, text: entry.text, done: true }} first={first} />;
    case "action":
      return (
        <ul className="shrink-0">
          <ActionItem action={{ ...entry, id: "" }} full />
        </ul>
      );
    case "confirm":
      return <Answer entry={entry} />;
    case "control":
      return <Control entry={entry} />;
  }
}

function Control({ entry: { on, by, acting } }: { entry: Entry & { kind: "control" } }) {
  const t = useText();
  return (
    <p className="shrink-0 px-3 py-1 text-center text-[12px] text-ink-2">
      {on ? t.past.controlOn : t.past.controlOff}: {controlReason(by)}
      {acting && t.past.whileActing}
    </p>
  );
}

/** How a request for approval ended; refusing, STOP and no answer look alike. */
function Answer({ entry: { name, args, allowed } }: { entry: Entry & { kind: "confirm" } }) {
  const t = useText();
  const Icon = allowed ? ShieldCheck : ShieldX;
  return (
    <p className="flex shrink-0 gap-2.5 rounded-xl bg-well px-3 py-2 text-[12px] text-ink-2">
      <Icon
        className={clsx("size-4 shrink-0", allowed ? "text-ok-ink" : "text-stop-ink")}
        aria-hidden
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <strong className="font-semibold text-ink">
          {allowed ? t.past.allowed : t.past.denied}
        </strong>
        {" · "}
        {actionLabel(name, args)}
        {Object.values(args).map((value, i) => (
          <span key={i} className="block font-mono">
            <VisibleText
              text={Array.isArray(value) ? value.map(asText).join(" + ") : asText(value)}
            />
          </span>
        ))}
      </span>
    </p>
  );
}

interface AskProps {
  all: boolean;
  disabled: boolean;
  yes: () => void;
  no: () => void;
}

function Ask({ all, disabled, yes, no }: AskProps) {
  const t = useText();
  const safe = useRef<HTMLButtonElement>(null);
  // The question pushes the page down, so the second click of a double click
  // may land on the answer: it wakes later, as in the approval sheet.
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    safe.current?.focus();
    const timer = setTimeout(() => setAwake(true), WAKE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div
      role="alertdialog"
      aria-labelledby="history-ask"
      className="mx-3 mb-2 flex shrink-0 flex-wrap items-center justify-end gap-2 rounded-2xl bg-stop-soft p-3"
    >
      <p id="history-ask" className="flex-[1_1_220px] text-[13px] font-medium text-stop-ink">
        {all ? t.past.askAll : t.past.askOne} {t.past.forGood}
      </p>
      <Button ref={safe} onClick={no}>
        {t.cancel}
      </Button>
      <Button variant="danger" disabled={disabled || !awake} onClick={yes}>
        {all ? t.past.yesAll : t.past.yesOne}
      </Button>
    </div>
  );
}

interface SmallProps extends ComponentProps<"button"> {
  danger?: boolean;
}

function Small({ danger, className, ...props }: SmallProps) {
  return (
    <button
      type="button"
      className={clsx(
        "press inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-3",
        "text-[13px] font-medium hover:bg-well disabled:text-ink-3 disabled:hover:bg-transparent",
        danger ? "text-stop-ink" : "text-ink",
        className,
      )}
      {...props}
    />
  );
}
