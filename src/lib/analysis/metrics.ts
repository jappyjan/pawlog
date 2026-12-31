import type { DayData } from "./days";
import type { Rate } from "./vitals";

export type DailyMetric = { kind: "behaviour"; id: string } | { kind: "stool" } | { kind: "walking" } | { kind: "weight" } | { kind: Rate };
export type Metric = DailyMetric | { kind: "calories" };

/**
 * The value of a metric on one day, or null when the day does not tell (unknown is never
 * zero). Calories have their own rules, see `feedingDay`.
 */
export function metricValue(d: DayData | undefined, m: DailyMetric): number | null {
  if (!d) return null;
  switch (m.kind) {
    case "behaviour":
      return d.behaviour.get(m.id) ?? null;
    case "stool":
      return d.stool ? d.stool.sum / d.stool.n : null;
    case "walking":
      // The total is only known when every walk has a duration.
      return d.walk && d.walk.durations.length === d.walk.n ? d.walk.durations.reduce((a, b) => a + b, 0) : null;
    case "weight":
      return d.weight ? d.weight.sum / d.weight.n : null;
    case "breathing":
    case "pulse": {
      const r = d[m.kind];
      return r ? r.sum / r.n : null;
    }
  }
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export type Stat = { avg: number | null; n: number };

export function stat(xs: (number | null | undefined)[]): Stat {
  const known = xs.filter((x): x is number => typeof x === "number");
  return { avg: mean(known), n: known.length };
}
