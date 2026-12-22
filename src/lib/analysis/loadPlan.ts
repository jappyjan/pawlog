import { EARLIEST_DAY } from "../../../convex/limits";
import type { Span } from "./compare";
import { addDays, addMonths, monthOfDay, type Day } from "./dates";
import { SWITCH_LOOKBACK_DAYS } from "./thresholds";

export type LoadPlan = {
  from: Day;
  to: Day;
  /** Days before the range that are needed as well, with nothing loaded in between. */
  extra: Span | null;
  /** The UTC months to fetch, oldest first. */
  months: string[];
};

/**
 * Which months a view needs. A trial's baseline can lie long before the range; only its own
 * months are added, so an old trial does not pull in everything logged since.
 */
export function loadPlan(range: Span, extra?: Span): LoadPlan {
  const valid = (day: Day) => (day < EARLIEST_DAY ? EARLIEST_DAY : day);
  const from = valid(range.from);
  const months = new Set<string>();
  // Months are UTC: the extra day either side covers households east and west of Greenwich.
  const add = (a: Day, b: Day) => {
    const last = monthOfDay(addDays(b, 1));
    for (let m = monthOfDay(addDays(a, -1)); m <= last; m = addMonths(m, 1)) months.add(m);
  };
  // A switch is only recognised against what was eaten before it, so start a bit earlier.
  add(addDays(from, -SWITCH_LOOKBACK_DAYS), range.to);
  const before = extra && extra.to >= EARLIEST_DAY && valid(extra.from) < from ? { from: valid(extra.from), to: extra.to < from ? extra.to : addDays(from, -1) } : null;
  if (before) add(before.from, before.to);
  return { from, to: range.to, extra: before, months: [...months].sort() };
}

/** Whether a day is inside what the plan loads for display. */
export const covers = (p: LoadPlan, day: Day) => (day >= p.from && day <= p.to) || (!!p.extra && day >= p.extra.from && day <= p.extra.to);
