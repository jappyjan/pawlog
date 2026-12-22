import { addDays, dayRange, type Day } from "./dates";
import { compareBehaviour, compareStool, type Comparison, type Span, type StoolComparison } from "./compare";
import type { Days } from "./days";
import { itemKcal, nameKey, resolveItem, type FoodIndex } from "./foods";
import { metricValue, stat } from "./metrics";
import { BEHAVIOUR_HIGH, LOOSE_SHARE_HIGH, MIN_DAYS_AVERAGE, SUMMARY_DAYS } from "./thresholds";
import { baselineSpan, type Trial } from "./trial";
import type { Entry, FoodInfo } from "./types";

export type Status = "ok" | "watch" | "noData";

/** The last four weeks, and what they are compared with: a running trial's baseline, else the four weeks before. */
export function summarySpans(today: Day, trial?: Trial): { current: Span; previous: Span; againstBaseline: boolean } {
  const current = { from: addDays(today, -(SUMMARY_DAYS - 1)), to: today };
  if (trial?.status === "active") {
    return { current: { from: trial.start > current.from ? trial.start : current.from, to: today }, previous: baselineSpan(trial), againstBaseline: true };
  }
  return { current, previous: { from: addDays(current.from, -SUMMARY_DAYS), to: addDays(current.from, -1) }, againstBaseline: false };
}

export function behaviourRow(days: Days, id: string, today: Day, trial?: Trial): Comparison & { status: Status; againstBaseline: boolean } {
  const spans = summarySpans(today, trial);
  const c = compareBehaviour(days, id, spans.previous, spans.current);
  const status: Status =
    c.after.n < MIN_DAYS_AVERAGE
      ? "noData"
      : c.change === "worse" || (c.after.avg! >= BEHAVIOUR_HIGH && c.change !== "better")
        ? "watch"
        : "ok";
  return { ...c, status, againstBaseline: spans.againstBaseline };
}

export function stoolRow(days: Days, today: Day, trial?: Trial): StoolComparison & { status: Status; warnings: number; againstBaseline: boolean } {
  const spans = summarySpans(today, trial);
  const c = compareStool(days, spans.previous, spans.current);
  // Warning signs count over the whole four weeks, trial or not.
  const warnings = dayRange(addDays(today, -(SUMMARY_DAYS - 1)), today).reduce((s, d) => s + (days.get(d)?.warnings ?? 0), 0);
  const status: Status = warnings
    ? "watch"
    : c.after.n < MIN_DAYS_AVERAGE
      ? "noData"
      : c.change === "worse" || c.looseAfter! >= LOOSE_SHARE_HIGH
        ? "watch"
        : "ok";
  return { ...c, status, warnings, againstBaseline: spans.againstBaseline };
}

/** Walking and digestion figures over the days of a span. */
export function activity(days: Days, span: Span) {
  const all = dayRange(span.from, span.to).map((d) => days.get(d));
  const walks = stat(all.map((d) => d?.walk?.n));
  const minutes = stat(all.map((d) => metricValue(d, { kind: "walking" })));
  const poops = stat(all.map((d) => (d?.poops ? d.poops : null)));
  const score = stat(all.map((d) => metricValue(d, { kind: "stool" })));
  const stools = all.reduce((s, d) => s + (d?.stool?.n ?? 0), 0);
  const ideal = all.reduce((s, d) => s + (d?.stool?.ideal ?? 0), 0);
  return {
    walks,
    minutes,
    poops,
    score,
    idealShare: stools ? ideal / stools : null,
    warnings: all.reduce((s, d) => s + (d?.warnings ?? 0), 0),
  };
}

export type UsedUnknown = {
  /** Foods without ingredient tags that were eaten, most used first. */
  untagged: { food: FoodInfo; uses: number }[];
  /** Typed names that match no food, most used first. */
  unlisted: { name: string; uses: number }[];
};

export function usedUnknown(entries: Entry[], foods: FoodIndex): UsedUnknown {
  const untagged = new Map<string, { food: FoodInfo; uses: number }>();
  const unlisted = new Map<string, { name: string; uses: number }>();
  for (const e of entries) {
    if (e.type !== "meal") continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, foods);
      if (!food) {
        const k = nameKey(item.name);
        if (!k) continue;
        const u = unlisted.get(k) ?? { name: item.name.trim(), uses: 0 };
        u.uses++;
        unlisted.set(k, u);
      } else if (food.ingredients === undefined) {
        const u = untagged.get(food.id) ?? { food, uses: 0 };
        u.uses++;
        untagged.set(food.id, u);
      }
    }
  }
  const byUses = <T extends { uses: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.uses - a.uses);
  return { untagged: byUses(untagged), unlisted: byUses(unlisted) };
}

/** What keeps days out of the feeding figures: names of what was eaten without known calories, most used first. */
export function withoutCalories(entries: Entry[], foods: FoodIndex): string[] {
  const uses = new Map<string, { name: string; n: number }>();
  for (const e of entries) {
    if (e.type !== "meal" || (e.kcal !== undefined && e.items?.every((i) => i.kcal === undefined))) continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, foods);
      if (food?.kind === "supplement" || itemKcal(item, food) !== undefined) continue;
      const name = food?.name ?? item.name.trim();
      const u = uses.get(nameKey(name)) ?? { name, n: 0 };
      u.n++;
      uses.set(nameKey(name), u);
    }
  }
  return [...uses.values()].sort((a, b) => b.n - a.n).map((u) => u.name);
}
