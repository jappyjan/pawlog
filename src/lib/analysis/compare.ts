import { dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { mean, metricValue, stat, type Stat } from "./metrics";
import {
  BEHAVIOUR_CHANGE,
  LOOSE_SHARE_CHANGE,
  MIN_DAYS_SIDE,
  MIN_WEIGHINS_SIDE,
  STOOL_SCORE_CHANGE,
  WEIGHT_CHANGE_SHARE,
} from "./thresholds";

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

export function compareStool(days: Days, before: Span, after: Span): StoolComparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "stool" });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  const looseBefore = looseShare(days, before);
  const looseAfter = looseShare(days, after);
  let change: Change | null = null;
  if (a.n >= MIN_DAYS_SIDE && b.n >= MIN_DAYS_SIDE) {
    const loose = looseAfter! - looseBefore!;
    const score = b.avg! - a.avg!;
    if (loose >= LOOSE_SHARE_CHANGE - 1e-9) change = "worse";
    else if (loose <= -LOOSE_SHARE_CHANGE + 1e-9) change = "better";
    // Without loose days the score only says firmer or softer; nearer 2–3 is better.
    else if (Math.abs(score) >= STOOL_SCORE_CHANGE - 1e-9)
      change = Math.abs(b.avg! - 2.5) > Math.abs(a.avg! - 2.5) ? "worse" : "better";
    else change = "same";
  }
  return { before: a, after: b, change, looseBefore, looseAfter };
}

export function compareWalking(days: Days, before: Span, after: Span): Comparison {
  const pick = (d: Day) => metricValue(days.get(d), { kind: "walking" });
  const a = stat(values(before, pick));
  const b = stat(values(after, pick));
  let change: Change | null = null;
  if (a.n >= MIN_DAYS_SIDE && b.n >= MIN_DAYS_SIDE) {
    const delta = a.avg! ? (b.avg! - a.avg!) / a.avg! : 0;
    change = delta >= 0.15 ? "up" : delta <= -0.15 ? "down" : "same";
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
