import type { Bucket } from "./buckets";
import { addDays, type Day } from "./dates";
import type { Days } from "./days";
import { feedingDay } from "./feeding";
import { metricValue, stat, type DailyMetric, type Stat } from "./metrics";
import type { SwitchView } from "./switches";
import { SWITCH_WINDOW } from "./thresholds";

/** One metric per bucket: the mean over logged days; nothing logged stays null. */
export const bucketStats = (days: Days, buckets: Bucket[], metric: DailyMetric): Stat[] =>
  buckets.map((b) => stat(b.days.map((d) => metricValue(days.get(d), metric))));

/** Calories per bucket, and whether unmarked days (which may miss meals) went into it. */
export function bucketCalories(days: Days, buckets: Bucket[], today: Day): (Stat & { estimate: boolean })[] {
  return buckets.map((b) => {
    const usable = b.days.map((d) => feedingDay(days, d, today)).filter((f) => f !== null && f !== "unknown");
    return { ...stat(usable.map((f) => f.kcal)), estimate: usable.some((f) => !f.marked) };
  });
}

/** Whether two weight points are close enough to join: no line across more than six weeks. */
export function joinsWeights(buckets: Bucket[], earlier: number, later: number): boolean {
  // The nominal width: the first and last bucket are cut off at the range.
  const size = Math.max(...buckets.map((b) => b.days.length));
  return (later - earlier) * size <= 42;
}

export type Period = { name: string; from: Day; to: Day; approximate?: boolean };

/**
 * The main food over time. Changes inside the range (markers and detected switches) start
 * their own period. What was eaten before the first of them is what that change replaced,
 * else what the meals show. A change from before the range only counts where there are no
 * meals to say otherwise: the switches that came after it may not be loaded.
 */
export function foodPeriods(switches: SwitchView[], mainDays: { day: Day; foods: Map<string, string> }[], from: Day, today: Day): Period[] {
  const sorted = [...switches].sort((a, b) => a.day.localeCompare(b.day));
  const changes = sorted.filter((s) => !(s.source === "detected" && s.dismissedId) && s.day <= today);
  const inRange = changes.filter((s) => s.day >= from);
  const next = inRange[0];
  const openingEnd = next ? addDays(next.day, -1) : today;
  const opening = mainDays.filter((d) => d.day >= from && d.day <= openingEnd);
  const out: Period[] = [];
  if (opening.length) {
    // A rejected detection is no change: what was eaten before it went on.
    const rejected = sorted.find((s) => s.source === "detected" && s.dismissedId && s.previous && s.day >= from && s.day <= openingEnd);
    const uses = new Map<string, number>();
    for (const d of opening.slice(0, SWITCH_WINDOW)) for (const name of d.foods.values()) uses.set(name, (uses.get(name) ?? 0) + 1);
    const name = next?.previous ?? rejected?.previous ?? [...uses].sort((a, b) => b[1] - a[1])[0][0];
    out.push({ name, from: opening[0].day, to: openingEnd });
  } else {
    const earlier = changes.filter((s) => s.day < from).at(-1);
    if (earlier && openingEnd >= from) out.push({ name: earlier.foodName, from, to: openingEnd });
  }
  inRange.forEach((s, i) => {
    const after = inRange[i + 1]?.day;
    const to = after ? addDays(after, -1) : today;
    if (to >= s.day) out.push({ name: s.foodName, from: s.day, to, approximate: s.approximate });
  });
  return out;
}
