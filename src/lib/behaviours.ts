import { addDays, startOfDay, startOfWeek } from "date-fns";
import i18n from "../i18n";
import type { Doc } from "../../convex/_generated/dataModel";

export type BehaviourLog = Doc<"behaviourLogs">;
export type Behaviour = Doc<"behaviours">;
export type Severity = BehaviourLog["severity"];

/** Offered when adding a behaviour. */
export const SUGGESTED_BEHAVIOURS = ["lickingPaws", "scratching", "chewingPaws", "headShaking", "scooting", "lickingLips", "eatingGrass", "restless"] as const;

/** In the order of the log buttons. */
export const SEVERITIES: Severity[] = [0, 1, 2, 3];

export const severityMeta: Record<Severity, { emoji: string; dot: string; btn: string; badge: string }> = {
  0: {
    emoji: "😌",
    dot: "bg-emerald-500",
    btn: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    badge: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  1: { emoji: "🙂", dot: "bg-amber-300", btn: "bg-amber-300/20 text-amber-800 dark:text-amber-200", badge: "bg-amber-300/20 text-amber-800 dark:text-amber-200" },
  2: { emoji: "😟", dot: "bg-orange-500", btn: "bg-orange-500/12 text-orange-700 dark:text-orange-300", badge: "bg-orange-500/12 text-orange-700 dark:text-orange-300" },
  3: { emoji: "😣", dot: "bg-red-500", btn: "bg-red-500/10 text-red-700 dark:text-red-300", badge: "bg-red-500/10 text-red-700 dark:text-red-300" },
};

export const severityLabel = (s: Severity) => i18n.t(`behaviours.severity.s${s}`);

/** Days that make up the "current" score, and the window before it that it is compared against. */
export const WINDOW_DAYS = 14;
/** A change in average severity smaller than this is noise, not a trend. */
const TREND_THRESHOLD = 0.3;

/**
 * Worst severity per local calendar day. Several notes on one day (e.g. "none" in the
 * morning, "severe" at night) count as that day's worst, so a bad day isn't averaged away.
 */
export function dailyWorst(logs: BehaviourLog[]) {
  const days = new Map<number, Severity>();
  for (const l of logs) {
    const day = startOfDay(l.at).getTime();
    days.set(day, Math.max(days.get(day) ?? 0, l.severity) as Severity);
  }
  return days;
}

/** Average of the daily worst over the observed days in [from, to); null when nothing was noted. */
function average(days: Map<number, Severity>, from: number, to: number) {
  let sum = 0;
  let n = 0;
  for (const [day, s] of days) {
    if (day >= from && day < to) {
      sum += s;
      n++;
    }
  }
  return n ? { avg: sum / n, days: n } : null;
}

export type Trend = "better" | "worse" | "same" | null;

/** Stats for one behaviour; `logs` are its observations (any order). */
export function behaviourStats(logs: BehaviourLog[], now = Date.now()) {
  const days = dailyWorst(logs);
  const today = startOfDay(now).getTime();
  const windowStart = addDays(today, -(WINDOW_DAYS - 1)).getTime();
  const prevStart = addDays(windowStart, -WINDOW_DAYS).getTime();
  const current = average(days, windowStart, Infinity);
  const prev = average(days, prevStart, windowStart);
  // Only compare once both windows have a few observed days.
  const previous = prev && prev.days >= 3 && current && current.days >= 3 ? prev.avg : null;
  let trend: Trend = null;
  if (current && previous !== null) {
    const delta = current.avg - previous;
    trend = delta <= -TREND_THRESHOLD ? "better" : delta >= TREND_THRESHOLD ? "worse" : "same";
  }
  const strip = Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const day = addDays(windowStart, i).getTime();
    return { day, severity: days.get(day) ?? null };
  });
  return {
    current: current?.avg ?? null,
    observedDays: current?.days ?? 0,
    previous,
    trend,
    strip,
    total: logs.length,
    lastAt: logs.reduce<number | null>((m, l) => (m === null || l.at > m ? l.at : m), null),
  };
}

/** The severity band an average falls into, for the badge. */
export const bandOf = (avg: number) => Math.min(3, Math.round(avg)) as Severity;

/** One decimal, in the current language's number format. */
export const fmtAvg = (avg: number) => avg.toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Per calendar week (Monday start) for the last `weeks` weeks: average daily worst severity
 * (null where nothing was noted), and how many days the behaviour was seen at all.
 */
export function weekly(logs: BehaviourLog[], weeks = 12, now = Date.now()) {
  const days = dailyWorst(logs);
  const thisWeek = startOfWeek(now, { weekStartsOn: 1 }).getTime();
  const starts = Array.from({ length: weeks }, (_, i) => addDays(thisWeek, -(weeks - 1 - i) * 7).getTime());
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? Infinity;
    const a = average(days, start, end);
    let seen = 0;
    for (const [day, s] of days) if (day >= start && day < end && s > 0) seen++;
    return { week: start, avg: a ? Math.round(a.avg * 10) / 10 : null, observed: a?.days ?? 0, seen };
  });
}
