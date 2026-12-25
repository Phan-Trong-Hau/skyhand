/** What the traces of the sessions say, over the REST API of src/skyhand/server.py. */

import { type Entry, isObject, request } from "./history";
import { text } from "./language";

type Fields = { [name: string]: any }; // what the file holds is checked before use

/** Milliseconds; null if there was nothing to measure. */
export interface Percentiles {
  p50: number | null;
  p95: number | null;
}
export interface Tool {
  name: string;
  count: number;
  errors: number;
  unchanged: number;
  ms: Percentiles;
}
/** Local time, as "2026-12-25". */
export interface Day {
  day: string;
  sessions: number;
  calls: number;
  errors: number;
}
export interface Stats {
  days: number;
  sessions: number;
  connections: { tried: number; lost: number; fatal: number };
  turns: { count: number; interrupted: number };
  firstMs: Percentiles;
  calls: Tool[];
  approvals: { asked: number; allowed: number };
  approvalMs: Percentiles;
  /** Null: not measured, which is not 0. */
  tokens: { prompt: number; response: number } | null;
  cost: number | null;
  byDay: Day[];
}

const isNumber = (value: unknown): value is number => typeof value === "number";
const number = (value: unknown) => (isNumber(value) ? value : null);
const string = (value: unknown) => (typeof value === "string" ? value : "");
const object = (value: unknown): Fields | null => (isObject(value) ? value : null);

/** These fields of it, or null unless all are numbers. */
function numbers<K extends string>(value: unknown, ...names: K[]): { [name in K]: number } | null {
  const found = object(value);
  if (!found || !names.every((name) => isNumber(found[name]))) return null;
  return Object.fromEntries(names.map((name) => [name, found[name]])) as { [name in K]: number };
}

const percentiles = (value: unknown): Percentiles => ({
  p50: number(object(value)?.p50),
  p95: number(object(value)?.p95),
});

export async function readStats(days: number): Promise<Stats> {
  const unreadable = () => new Error(text().past.unreadable);
  const found = await request(`/api/stats?days=${days}`, { missing: text().past.unreadable });
  const own = numbers(found, "days", "sessions");
  const connections = numbers(found.connections, "tried", "lost", "fatal");
  const turns = numbers(found.turns, "count", "interrupted");
  const approvals = numbers(found.approvals, "asked", "allowed");
  if (!own || !connections || !turns || !approvals) throw unreadable();
  if (!Array.isArray(found.calls) || !Array.isArray(found.by_day)) throw unreadable();
  return {
    ...own,
    connections,
    turns,
    approvals,
    firstMs: percentiles(found.turns.first_ms),
    approvalMs: percentiles(found.approvals.ms),
    calls: found.calls.flatMap(parseTool),
    tokens: numbers(found.tokens, "prompt", "response"),
    cost: number(found.cost_usd),
    byDay: found.by_day.flatMap(parseDay),
  };
}

function parseTool(tool: unknown): Tool[] {
  const counts = numbers(tool, "count", "errors", "unchanged");
  const { name, ms } = object(tool) ?? {};
  return counts && typeof name === "string" ? [{ name, ...counts, ms: percentiles(ms) }] : [];
}

function parseDay(value: unknown): Day[] {
  const counts = numbers(value, "sessions", "calls", "errors");
  const day = string(object(value)?.day);
  return counts && /^\d{4}-\d\d-\d\d$/.test(day) ? [{ day, ...counts }] : [];
}

const nameOf = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

/** Every day of the period: the server names only those on which something happened. */
export function fillDays(some: Day[], days: number, today = new Date()): Day[] {
  const known = new Map(some.map((day) => [day.day, day]));
  // By the hour, the period begins within the day before the first whole one.
  const all = Array.from({ length: days + 1 }, (_, i) => {
    const day = nameOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + i));
    return known.get(day) ?? { day, sessions: 0, calls: 0, errors: 0 };
  });
  return known.has(all[0]!.day) ? all : all.slice(1);
}

/** At noon, so that no time zone makes it another day. */
export const dateOf = (day: string) => new Date(`${day}T12:00:00`);

export interface Call {
  kind: "call";
  name: string;
  args: Fields;
  approval: string | null;
  ms: { [step in "wait" | "approval" | "act" | "look" | "total"]: number | null };
  /** Null: it never ran. */
  result: Fields | null;
  /** What the model got as the answer; null if it got none. */
  told: Fields | null;
  pictureBytes: number;
  withdrawn: boolean;
}

/** As in the table of docs/superpowers/specs/2026-12-25-platform-design.md; `at` in milliseconds. */
export type TraceRecord = { at: number } & (
  | {
      kind: "connect";
      provider: string;
      model: string;
      app: string;
      level: string;
      language: string;
      resumed: boolean;
      instruction: string;
      tools: unknown[];
    }
  | { kind: "connected"; ms: number | null }
  | { kind: "lost"; detail: string; fatal: boolean }
  | { kind: "note"; text: string }
  | {
      kind: "turn";
      n: number | null;
      firstMs: number | null;
      heardMs: number;
      spokenMs: number;
      frames: number;
      frameBytes: number;
      end: string;
    }
  | Call
  | { kind: "usage"; counts: [UsageName, number, [string, number][]][] }
);

const USAGE = ["prompt", "cached", "response", "tool", "thoughts", "total"] as const;
export type UsageName = (typeof USAGE)[number];

export async function readTrace(id: number): Promise<TraceRecord[]> {
  const { trace } = await request(`/api/sessions/${id}/trace`);
  if (!Array.isArray(trace)) throw new Error(text().past.unreadable);
  return trace.flatMap(parseRecord);
}

/** Nothing for a record this page does not understand. */
function parseRecord(record: unknown): TraceRecord[] {
  if (!isObject(record) || !isObject(record.data) || !isNumber(record.at)) return [];
  const at = record.at * 1000;
  const data: Fields = record.data;
  switch (record.kind) {
    case "connect":
      return [
        {
          at,
          kind: "connect",
          provider: string(data.provider),
          model: string(data.model),
          app: string(data.app),
          level: string(data.level),
          language: string(data.language),
          resumed: data.resumed === true,
          instruction: string(data.instruction),
          tools: Array.isArray(data.tools) ? data.tools : [],
        },
      ];
    case "connected":
      return [{ at, kind: "connected", ms: number(data.ms) }];
    case "lost":
      return [{ at, kind: "lost", detail: string(data.detail), fatal: data.fatal === true }];
    case "note":
      return typeof data.text === "string" ? [{ at, kind: "note", text: data.text }] : [];
    case "turn":
      return [
        {
          at,
          kind: "turn",
          n: number(data.n),
          firstMs: number(data.first_ms),
          heardMs: number(data.audio_in_ms) ?? 0,
          spokenMs: number(data.audio_out_ms) ?? 0,
          frames: number(data.frames) ?? 0,
          frameBytes: number(data.frame_bytes) ?? 0,
          end: string(data.end),
        },
      ];
    case "call":
      return typeof data.name === "string" ? [{ at, ...parseCall(data.name, data) }] : [];
    case "usage":
      return [{ at, kind: "usage", counts: USAGE.flatMap((name) => parseCount(name, data)) }];
  }
  return [];
}

const parseCall = (name: string, data: Fields): Call => ({
  kind: "call",
  name,
  args: object(data.args) ?? {},
  approval: string(data.approval) || null,
  ms: {
    wait: number(data.wait_ms),
    approval: number(data.approval_ms),
    act: number(data.act_ms),
    look: number(data.look_ms),
    total: number(data.total_ms),
  },
  result: object(data.result),
  told: object(data.told),
  pictureBytes: number(data.picture_bytes) ?? 0,
  withdrawn: data.withdrawn === true,
});

function parseCount(name: UsageName, data: Fields): [UsageName, number, [string, number][]][] {
  const by = Object.entries(object(data[`${name}_by`]) ?? {});
  const parts = by.filter((part): part is [string, number] => isNumber(part[1]));
  return isNumber(data[name]) ? [[name, data[name], parts]] : [];
}

const SLACK = 1000; // an entry and its record are written by themselves

/**
 * What was said and what was recorded, by time. A call says more than the entries
 * of its approval and action, so these are left out; they stay if tracing had ended.
 */
export function timeline(entries: Entry[], records: TraceRecord[]): (Entry | TraceRecord)[] {
  const calls = records.filter((record) => record.kind === "call");
  const told = (entry: Entry) =>
    (entry.kind === "action" || entry.kind === "confirm") &&
    calls.some(
      ({ name, at, ms }) =>
        name === entry.name &&
        entry.at >= at - (ms.total ?? 0) - SLACK &&
        entry.at <= at + SLACK,
    );
  const kept: (Entry | TraceRecord)[] = entries.filter((entry) => !told(entry));
  return [...kept, ...records].sort((a, b) => a.at - b.at);
}
