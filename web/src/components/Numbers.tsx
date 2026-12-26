import clsx from "clsx";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { actionLabel } from "../lib/describe";
import { useLoad } from "../lib/hooks";
import { useText } from "../lib/language";
import { dateOf, type Day, fillDays, readStats, type Stats, type Tool } from "../lib/trace";
import { Loading, Problem } from "./ui/loading";
import { VisibleText } from "./VisibleText";

const DAYS = 30; // as long as traces are kept
const load = () => readStats(DAYS);

/** What the traces add up to. It says what was sent, never whether that worked. */
export function Numbers() {
  const t = useText();
  const { data, error, retry } = useLoad(load);
  const region = useRef<HTMLDivElement>(null);
  const empty = data && data.sessions === 0 && data.byDay.length === 0;
  return (
    <div
      ref={region}
      role="group"
      aria-label={t.numbers.tab}
      tabIndex={0}
      className="scroller flex flex-1 select-text flex-col gap-5 px-4 pb-5 pt-3"
    >
      <div role="status" className="-mx-4 empty:hidden">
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
      {empty && (
        <p className="m-auto max-w-[280px] pb-8 text-center text-[13px] text-ink-2">
          {t.numbers.empty}
        </p>
      )}
      {data && !empty && (
        <>
          <p className="text-[12px] text-ink-2">
            <strong className="font-semibold text-ink">{t.numbers.period(data.days)}.</strong>{" "}
            {t.numbers.caveat}
          </p>
          <Tiles stats={data} />
          <Daily some={data.byDay} days={data.days} />
          <Tools tools={data.calls} />
        </>
      )}
    </div>
  );
}

function Tiles({ stats }: { stats: Stats }) {
  const t = useText();
  const { sessions, turns, connections, firstMs, approvals, approvalMs, tokens, cost } = stats;
  const { numbers: own, seconds } = t;
  const count = (value: number) => value.toLocaleString(t.locale);
  return (
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <Tile name={own.sessions} value={count(sessions)}>
        {own.turns(turns.count, turns.interrupted)}
      </Tile>
      <Tile name={own.first} value={firstMs.p50 === null ? null : seconds(firstMs.p50)}>
        {firstMs.p95 !== null && own.within(seconds(firstMs.p95))}
      </Tile>
      <Tile name={own.lost} value={count(connections.lost)}>
        {own.lostOf(connections.tried, connections.fatal)}
      </Tile>
      <Tile name={own.approvals} value={count(approvals.allowed)}>
        {own.approvalsOf(approvals.asked)}
        {approvalMs.p50 !== null && `; ${own.answered(seconds(approvalMs.p50))}`}
      </Tile>
      <Tile name={own.tokens} value={tokens && count(tokens.prompt + tokens.response)}>
        {tokens && own.tokensOf(tokens.prompt, tokens.response)}
      </Tile>
      <Tile name={own.cost} value={cost === null ? null : own.money(cost)}>
        {own.estimate}
      </Tile>
    </dl>
  );
}

interface TileProps {
  name: string;
  /** Null: not measured. */
  value: string | null;
  children: ReactNode;
}

function Tile({ name, value, children }: TileProps) {
  const t = useText();
  return (
    <div className="rounded-2xl bg-well px-3.5 py-3">
      <dt className="text-[12px] font-medium text-ink-2">{name}</dt>
      <dd>
        <span
          className={clsx(
            "block min-h-7 [overflow-wrap:anywhere]",
            value === null ? "pt-1 text-[14px] text-ink-2" : "title-2 pt-0.5 font-semibold text-ink",
          )}
        >
          {value ?? t.numbers.notMeasured}
        </span>
        <span className="block text-[12px] text-ink-2">{children}</span>
      </dd>
    </div>
  );
}

const share = (part: number, whole: number) => `${(100 * part) / whole}%`;

/** Bars for the eye; the same numbers are in the table below them. */
function Daily({ some, days }: { some: Day[]; days: number }) {
  const t = useText();
  const { numbers: own } = t;
  const all = useMemo(() => fillDays(some, days), [some, days]);
  const [pointed, setPointed] = useState<Day | null>(null);
  const most = Math.max(1, ...all.map(({ calls }) => calls));
  const date = ({ day }: Day) =>
    dateOf(day).toLocaleDateString(t.locale, { day: "numeric", month: "short" });
  return (
    <section aria-labelledby="numbers-daily">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Heading id="numbers-daily">{own.daily}</Heading>
        <span className="flex-1" />
        <Key color="bg-accent">{own.fine}</Key>
        <Key color="bg-stop-ink">{own.errors}</Key>
      </div>
      <div aria-hidden className="mt-2">
        <p className="h-5 truncate text-[12px] tabular-nums text-ink-2">
          {pointed && (
            <>
              <strong className="font-semibold text-ink">{date(pointed)}</strong>{" "}
              {own.dayText(pointed.calls, pointed.errors, pointed.sessions)}
            </>
          )}
        </p>
        <div className="flex gap-2">
          <div className="flex h-28 flex-col justify-between text-right text-[11px] leading-none tabular-nums text-ink-2">
            <span>{most.toLocaleString(t.locale)}</span>
            <span>0</span>
          </div>
          <div
            onPointerLeave={() => setPointed(null)}
            className="flex h-28 min-w-0 flex-1 border-y border-hairline"
          >
            {all.map((day) => (
              <div
                key={day.day}
                data-day={day.day}
                onPointerEnter={() => setPointed(day)}
                className={clsx(
                  "flex min-w-0 flex-1 flex-col items-center justify-end px-px",
                  pointed === day && "bg-well",
                )}
              >
                <Bar calls={day.calls} errors={Math.min(day.errors, day.calls)} most={most} />
              </div>
            ))}
          </div>
        </div>
        <p className="mt-1 flex justify-between pl-6 text-[11px] text-ink-2">
          <span>{date(all[0]!)}</span>
          <span>{date(all.at(-1)!)}</span>
        </p>
      </div>
      <details className="mt-1 text-[12px]">
        <summary className="w-fit cursor-pointer rounded-md text-accent-ink">{own.asTable}</summary>
        <Table
          label={own.daily}
          head={[own.day, own.sessions, own.count, own.errors]}
          rows={all.map((day) => [day.day, [date(day), day.sessions, day.calls, day.errors]])}
        />
      </details>
    </section>
  );
}

function Bar({ calls, errors, most }: { calls: number; errors: number; most: number }) {
  if (!calls) return null;
  return (
    <div
      className="flex min-h-[3px] w-full max-w-[24px] flex-col gap-0.5 overflow-hidden rounded-t-[4px]"
      style={{ height: share(calls, most) }}
    >
      {errors > 0 && (
        <div className="min-h-[3px] shrink-0 bg-stop-ink" style={{ height: share(errors, calls) }} />
      )}
      {calls > errors && <div className="min-h-0 flex-1 bg-accent" />}
    </div>
  );
}

const Heading = ({ id, children }: { id: string; children: ReactNode }) => (
  <h3 id={id} className="text-[13px] font-semibold text-ink">
    {children}
  </h3>
);

const Key = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-[12px] text-ink-2">
    <span className={clsx("size-2.5 rounded-[3px]", color)} aria-hidden />
    {children}
  </span>
);

function Tools({ tools }: { tools: Tool[] }) {
  const t = useText();
  const { numbers: own, seconds } = t;
  const time = (ms: number | null) => (ms === null ? own.notMeasured : seconds(ms));
  return (
    <section aria-labelledby="numbers-tools">
      <Heading id="numbers-tools">{own.tools}</Heading>
      {tools.length === 0 ? (
        <p className="mt-1 text-[12px] text-ink-2">{own.noTools}</p>
      ) : (
        <>
          <Table
            label={own.tools}
            head={[own.tool, own.count, own.errors, own.unchanged, own.median, own.p95]}
            rows={tools.map(({ name, count, errors, unchanged, ms }) => [
              name,
              [<ToolName name={name} />, count, errors, unchanged, time(ms.p50), time(ms.p95)],
            ])}
          />
          <p className="mt-1.5 text-[12px] text-ink-2">{own.toolsNote}</p>
        </>
      )}
    </section>
  );
}

/** One name for every click or scroll, whatever its button or direction. */
function ToolName({ name }: { name: string }) {
  const { actions } = useText();
  if (name === "scroll") return actions.scroll;
  return <VisibleText text={actionLabel(name, {})} />; // the model may ask for a tool that there is not
}

interface TableProps {
  label: string;
  head: string[];
  /** Each with its key; the first cell names the row. */
  rows: [key: string, cells: ReactNode[]][];
}

function Table({ label, head, rows }: TableProps) {
  const t = useText();
  return (
    <div className="mt-1.5 overflow-x-auto">
      <table aria-label={label} className="w-full text-[12px] tabular-nums text-ink">
        <thead>
          <tr className="text-ink-2">
            {head.map((name, i) => (
              <th
                key={name}
                scope="col"
                className={clsx("px-2 py-1.5 align-bottom font-medium", i ? "text-right" : "pl-0 text-left")}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, [name, ...cells]]) => (
            <tr key={key} className="border-t border-hairline">
              <th scope="row" className="py-1.5 pr-2 text-left font-medium [overflow-wrap:anywhere]">
                {name}
              </th>
              {cells.map((cell, i) => (
                <td key={i} className="whitespace-nowrap px-2 py-1.5 text-right">
                  {typeof cell === "number" ? cell.toLocaleString(t.locale) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
