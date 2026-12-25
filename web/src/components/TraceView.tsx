import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { actionLabel, asText, controlReason, errorText } from "../lib/describe";
import type { Entry } from "../lib/history";
import { useLoad } from "../lib/hooks";
import { LANGUAGES, useText } from "../lib/language";
import { isLevel } from "../lib/level";
import { type Call, readTrace, timeline, type TraceRecord } from "../lib/trace";
import { Loading, Problem } from "./ui/loading";
import { VisibleText } from "./VisibleText";

interface Props {
  id: number;
  /** What the history holds of the session; undefined until it has been read. */
  entries: Entry[] | undefined;
}

/** What happened in a session, with what the model was told. Read-only, and all of it plain text. */
export function TraceView({ id, entries }: Props) {
  const t = useText();
  const [load] = useState(() => () => readTrace(id));
  const { data, error, retry } = useLoad(load);
  const region = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={region}
      role="group"
      aria-label={t.trace.label}
      tabIndex={0}
      className="scroller flex flex-1 select-text flex-col px-4 pb-3 pt-2"
    >
      <div role="status" className="-mx-4">
        {error && (
          <Problem
            text={error}
            retry={() => {
              region.current?.focus({ preventScroll: true }); // the button is about to go
              retry();
            }}
          />
        )}
        {!data && !error && <Loading />}
      </div>
      {data?.length === 0 && (
        <p className="m-auto max-w-[280px] pb-8 text-center text-[13px] text-ink-2">
          {t.trace.empty}
        </p>
      )}
      {!!data?.length && (
        <ol>
          {timeline(entries ?? [], data).map((item, i) => (
            <li
              key={i}
              className="flex gap-3 border-t border-hairline py-2 text-[12px] text-ink-2 first:border-t-0"
            >
              <time className="w-[52px] shrink-0 tabular-nums">
                {new Date(item.at).toLocaleTimeString(t.locale, { hourCycle: "h23" })}
              </time>
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <Item item={item} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const Name = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <strong className={clsx("font-semibold", bad ? "text-stop-ink" : "text-ink")}>{children}</strong>
);

/** Text that somebody else chose: set apart, so that it cannot pass for Skyhand's own. */
const Quote = ({ children }: { children: string }) => (
  <p className="mt-1 whitespace-pre-wrap rounded-xl bg-well px-3 py-2 text-ink">
    <VisibleText text={children} />
  </p>
);

const joined = (...parts: (string | false | null)[]) => parts.filter(Boolean).join(" · ");

function Item({ item }: { item: Entry | TraceRecord }) {
  const t = useText();
  const { trace: own, seconds } = t;
  switch (item.kind) {
    case "user":
    case "model":
      return (
        <>
          <Name>{item.kind === "user" ? t.transcript.you : "Skyhand"}</Name>
          <Quote>{item.text}</Quote>
        </>
      );
    case "control":
      return (
        <>
          <Name>{item.on ? t.past.controlOn : t.past.controlOff}</Name>: {controlReason(item.by)}
          {item.acting && t.past.whileActing}
        </>
      );
    case "confirm":
      return (
        <>
          <Name>{item.allowed ? t.past.allowed : t.past.denied}</Name>:{" "}
          <VisibleText text={actionLabel(item.name, item.args)} />
          <Values of={item.args} />
        </>
      );
    case "action":
      return (
        <>
          <Name>
            <VisibleText text={actionLabel(item.name, item.args)} />
          </Name>
          : {"error" in item.result ? <VisibleText text={errorText(item.result.error)} /> : own.sent}
          <Values of={item.args} />
        </>
      );
    case "connect":
      return <Connect record={item} />;
    case "connected":
      return (
        <>
          <Name>{own.connected}</Name>
          {item.ms !== null && ` · ${seconds(item.ms)}`}
        </>
      );
    case "lost":
      return (
        <>
          <Name bad>{own.lost}</Name> · <VisibleText text={item.detail} /> {item.fatal && own.fatal}
        </>
      );
    case "note":
      return (
        <>
          <Name>{own.note}</Name>
          <Quote>{item.text}</Quote>
        </>
      );
    case "turn": {
      const { n, end, firstMs, heardMs, spokenMs, frames, frameBytes } = item;
      return (
        <>
          <Name>{own.turn(n)}</Name>
          {" · "}
          {joined(
            Object.hasOwn(own.ends, end) && own.ends[end as keyof typeof own.ends],
            firstMs !== null && own.first(seconds(firstMs)),
            heardMs > 0 && own.heard(seconds(heardMs)),
            spokenMs > 0 && own.spoken(seconds(spokenMs)),
            frames > 0 && own.pictures(frames, frameBytes),
          )}
        </>
      );
    }
    case "usage":
      return (
        <>
          <Name>{own.usage}</Name>
          {item.counts.map(([name, count, parts]) => (
            <span key={name} className="block tabular-nums">
              {own.counts[name]}: {count.toLocaleString(t.locale)}
              {parts.length > 0 &&
                ` (${parts.map(([part, n]) => `${part} ${n.toLocaleString(t.locale)}`).join(", ")})`}
            </span>
          ))}
        </>
      );
    case "call":
      return <CallItem call={item} />;
  }
}

function Connect({ record }: { record: TraceRecord & { kind: "connect" } }) {
  const t = useText();
  const { trace: own } = t;
  const { provider, model, app, level, language, resumed, instruction, tools } = record;
  return (
    <>
      <Name>{resumed ? own.resumed : own.connect}</Name>
      <span className="block">
        {joined(
          provider,
          model,
          level && own.level(isLevel(level) ? t.levels[level].name : level),
          LANGUAGES.find(({ id }) => id === language)?.name ?? language,
          app && own.app(app),
        )}
      </span>
      {instruction && (
        <Fold name={own.instruction}>
          <p className="whitespace-pre-wrap rounded-xl bg-well px-3 py-2 text-ink">{instruction}</p>
        </Fold>
      )}
      {tools.length > 0 && (
        <Fold name={own.tools(tools.length)}>
          <ul className="space-y-1 rounded-xl bg-well px-3 py-2 font-mono text-ink">
            {tools.map((tool, i) => (
              <li key={i}>
                <VisibleText text={asText(tool)} />
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
}

function Fold({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <details className="group mt-1 first:mt-0">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-md text-ink">
        <ChevronRight className="size-3.5 shrink-0 group-open:rotate-90" aria-hidden />
        <span className="min-w-0">{name}</span>
      </summary>
      <div className="mt-1 pl-[18px]">{children}</div>
    </details>
  );
}

function CallItem({ call }: { call: Call }) {
  const t = useText();
  const { trace: own, seconds } = t;
  const { name, args, approval, ms, result, told, pictureBytes } = call;
  const steps = (["wait", "approval", "act", "look", "total"] as const).filter((step) => ms[step] !== null);
  return (
    <Fold
      name={
        <>
          <Name>
            <VisibleText text={actionLabel(name, args)} />
          </Name>
          {" · "}
          <Outcome call={call} />
        </>
      }
    >
      <Part name={own.arguments}>
        <Values of={args} />
      </Part>
      {approval && Object.hasOwn(own.approvals, approval) && (
        <p className="mt-2">{own.approvals[approval as keyof typeof own.approvals]}</p>
      )}
      <Part name={own.result}>{result ? <Values of={result} /> : <p>{own.neverRan}</p>}</Part>
      <Part name={own.told}>
        {told ? <Values of={told} /> : <p>{own.toldNothing}</p>}
        {pictureBytes > 0 && <p>{own.picture(pictureBytes)}</p>}
      </Part>
      {steps.length > 0 && (
        <Part name={own.steps}>
          <dl className="mt-1 grid w-fit grid-cols-[auto_auto] gap-x-4 tabular-nums">
            {steps.map((step) => (
              <div key={step} className="contents">
                <dt>{own[step]}</dt>
                <dd className="text-right text-ink">{seconds(ms[step]!)}</dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
    </Fold>
  );
}

/** In a word. That input was sent does not say that it did what was wanted. */
function Outcome({ call: { result, told, withdrawn } }: { call: Call }) {
  const { trace: own } = useText();
  if (!result) return withdrawn ? own.withdrawn : own.neverRan;
  if (!("ok" in result)) {
    const error = result.error === undefined ? own.neverRan : errorText(asText(result.error));
    return (
      <span className="text-stop-ink">
        <VisibleText text={error} />
      </span>
    );
  }
  return told?.screen_changed === false ? own.unchanged : own.sent;
}

const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="mt-2 first:mt-0">
    <h4 className="font-medium text-ink">{name}</h4>
    {children}
  </div>
);

/** The fields of an object from the model or for it, as they are. */
function Values({ of }: { of: { [name: string]: unknown } }) {
  const t = useText();
  const all = Object.entries(of);
  if (all.length === 0) return <p>{t.trace.none}</p>;
  return (
    <dl className="mt-1 rounded-xl bg-well px-3 py-2 font-mono text-ink">
      {all.map(([name, value]) => (
        <div key={name}>
          <dt className="inline text-ink-2">
            <VisibleText text={name} />:{" "}
          </dt>
          <dd className="inline whitespace-pre-wrap">
            <VisibleText text={asText(value)} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
