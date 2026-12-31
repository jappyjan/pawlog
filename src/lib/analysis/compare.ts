import { dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { intakeBetween } from "./feeding";
import { mean, metricValue, stat, type Stat } from "./metrics";
import {
  BEHAVIOUR_CHANGE,
  IDEAL_STOOL_CENTRE,
  INTAKE_CHANGE,
  LOOSE_SHARE_CHANGE,
  MIN_DAYS_AVERAGE,
  MIN_DAYS_SIDE,
  MIN_RATE_DAYS_SIDE,
  MIN_WEIGHINS_SIDE,
  RATE_CHANGE,
  STOOL_SCORE_CHANGE,
  WALKING_CHANGE,
  WEIGHT_CHANGE_SHARE,
} from "./thresholds";
import type { Rate } from "./vitals";

export type Span = { from: Day; to: Day };
export type Change = "better" | "worse" | "same" | "up" | "down";

export type Comparison = {
  before: Stat;
  after: Stat;
  /** null = too few days on a side. */
  change: Change | null;
};

export type StoolComparison = Comparison & { looseBefore: number | null; looseAfter: number | null };

const values = (span: Span, pick: (day: Day) => number | null) =>
  span.from > span.to ? [] : dayRange(span.from, span.to).map(pick);

export function compareBehaviour(days: Days, id: string, before: Span, after: Span): Comparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "behaviour", id });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  let change: Change | null = null;
  if (a.n >= MIN_DAYS_SIDE && b.n >= MIN_DAYS_SIDE) {
    const delta = b.avg! - a.avg!;
    change = delta >= BEHAVIOUR_CHANGE - 1e-9 ? "worse" : delta <= -BEHAVIOUR_CHANGE + 1e-9 ? "better" : "same";
  }
  return { before: a, after: b, change };
}

export function looseShare(days: Days, span: Span): number | null {
  return mean(values(span, (d) => (days.get(d)?.stool ? Number(days.get(d)!.stool!.loose) : null)).filter((x) => x !== null));
}

type StoolStats = { avg: number; loose: number };

/** Loose days decide first; without a clear change in them, nearer to the ideal score is better. */
export function stoolChange(before: StoolStats, after: StoolStats): "better" | "worse" | "same" {
  const loose = after.loose - before.loose;
  if (loose >= LOOSE_SHARE_CHANGE - 1e-9) return "worse";
  if (loose <= -LOOSE_SHARE_CHANGE + 1e-9) return "better";
  if (Math.abs(after.avg - before.avg) < STOOL_SCORE_CHANGE - 1e-9) return "same";
  const off = (avg: number) => Math.abs(avg - IDEAL_STOOL_CENTRE);
  return off(after.avg) > off(before.avg) ? "worse" : "better";
}

export function compareStool(days: Days, before: Span, after: Span): StoolComparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "stool" });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  const looseBefore = looseShare(days, before);
  const looseAfter = looseShare(days, after);
  const enough = a.n >= MIN_DAYS_SIDE && b.n >= MIN_DAYS_SIDE;
  const change = enough ? stoolChange({ avg: a.avg!, loose: looseBefore! }, { avg: b.avg!, loose: looseAfter! }) : null;
  return { before: a, after: b, change, looseBefore, looseAfter };
}

export function compareWalking(days: Days, before: Span, after: Span): Comparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "walking" });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  let change: Change | null = null;
  if (a.n >= MIN_DAYS_SIDE && b.n >= MIN_DAYS_SIDE) {
    const delta = a.avg! ? (b.avg! - a.avg!) / a.avg! : 0;
    change = delta >= WALKING_CHANGE ? "up" : delta <= -WALKING_CHANGE ? "down" : "same";
  }
  return { before: a, after: b, change };
}

export function compareWeight(days: Days, before: Span, after: Span): Comparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "weight" });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  let change: Change | null = null;
  if (a.n >= MIN_WEIGHINS_SIDE && b.n >= MIN_WEIGHINS_SIDE) {
    const delta = (b.avg! - a.avg!) / a.avg!;
    change = delta >= WEIGHT_CHANGE_SHARE ? "up" : delta <= -WEIGHT_CHANGE_SHARE ? "down" : "same";
  }
  return { before: a, after: b, change };
}

/** Breathing or pulse at rest, by the averages of the days it was counted on. */
export function compareRate(days: Days, rate: Rate, before: Span, after: Span): Comparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: rate });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  let change: Change | null = null;
  if (a.n >= MIN_RATE_DAYS_SIDE && b.n >= MIN_RATE_DAYS_SIDE) {
    const delta = (b.avg! - a.avg!) / a.avg!;
    change = delta >= RATE_CHANGE - 1e-9 ? "up" : delta <= -RATE_CHANGE + 1e-9 ? "down" : "same";
  }
  return { before: a, after: b, change };
}

/**
 * Calories have their own rules (marked days, unknowns), shared with the feeding card. Unmarked
 * days may miss meals, so their side is never called the lower one (`unsure`).
 */
export function compareCalories(days: Days, before: Span, after: Span, today: Day): Comparison & { estimate: boolean; unsure: boolean } {
  const [a, b] = [before, after].map((s) => intakeBetween(days, s.from, s.to > today ? today : s.to, today, MIN_DAYS_AVERAGE, MIN_DAYS_SIDE));
  let change: Change | null = null;
  let unsure = false;
  if (a.days.length >= MIN_DAYS_SIDE && b.days.length >= MIN_DAYS_SIDE) {
    const delta = a.avg ? (b.avg! - a.avg) / a.avg : b.avg ? Infinity : 0;
    change = delta >= INTAKE_CHANGE - 1e-9 ? "up" : delta <= -INTAKE_CHANGE + 1e-9 ? "down" : "same";
    const lower = change === "up" ? a : change === "down" ? b : null;
    if (lower?.mode === "estimate") [change, unsure] = [null, true];
  }
  return {
    before: { avg: a.avg, n: a.days.length },
    after: { avg: b.avg, n: b.days.length },
    change,
    unsure,
    estimate: [a, b].some((i) => i.mode === "estimate" && i.days.length > 0),
  };
}
