import type { Bucket } from "./buckets";
import { addDays, type Day } from "./dates";
import type { Days } from "./days";
import { feedingDay } from "./feeding";
import { metricValue, stat, type DailyMetric, type Stat } from "./metrics";
import type { SwitchView } from "./switches";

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

export type Period = { name: string; from: Day; to: Day; approximate?: boolean };

/**
 * The main food over time, from the switches (manual and detected), including those from
 * before `from`. Before the first switch the previous food is shown if it is known; without
 * any switch, what a dismissed detection says was eaten before, else the usual food.
 */
export function foodPeriods(switches: SwitchView[], mainDays: { day: Day; foods: Map<string, string> }[], from: Day, today: Day): Period[] {
  const changes = switches.filter((s) => !(s.source === "detected" && s.dismissedId) && s.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const first = mainDays.find((d) => d.day >= from)?.day;
  if (!changes.length) {
    if (!first) return [];
    const uses = new Map<string, number>();
    for (const d of mainDays) for (const name of d.foods.values()) uses.set(name, (uses.get(name) ?? 0) + 1);
    // A rejected detection is no change: what was eaten before it went on.
    const rejected = [...switches].sort((a, b) => a.day.localeCompare(b.day)).find((s) => s.source === "detected" && s.dismissedId && s.previous);
    const usual = rejected?.previous ?? [...uses].sort((a, b) => b[1] - a[1])[0][0];
    return [{ name: usual, from: first, to: today }];
  }
  const out: Period[] = [];
  const before = changes[0].previous;
  if (before && first && first < changes[0].day) out.push({ name: before, from: first, to: addDays(changes[0].day, -1) });
  changes.forEach((s, i) => {
    const next = changes[i + 1]?.day;
    const to = next ? addDays(next, -1) : today;
    if (to >= s.day) out.push({ name: s.foodName, from: s.day, to, approximate: s.approximate });
  });
  return out.filter((p) => p.to >= from).map((p) => (p.from < from ? { ...p, from } : p));
}
