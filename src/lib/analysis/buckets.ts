import { addDays, dayRange, diffDays, startOfWeek, type Day } from "./dates";

export type Bucket = { from: Day; to: Day; days: Day[] };

/** Weekly buckets (Monday first), wider for long ranges so there are never more than `max`. */
export function buckets(from: Day, to: Day, max = 60): Bucket[] {
  const start = startOfWeek(from);
  const weeks = Math.floor(diffDays(start, to) / 7) + 1;
  const size = 7 * Math.max(1, Math.ceil(weeks / max));
  const out: Bucket[] = [];
  for (let d = start; d <= to; d = addDays(d, size)) {
    const end = addDays(d, size - 1);
    const clipped = { from: d < from ? from : d, to: end > to ? to : end };
    out.push({ ...clipped, days: dayRange(clipped.from, clipped.to) });
  }
  return out;
}
