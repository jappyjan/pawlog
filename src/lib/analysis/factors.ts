import type { Day } from "./dates";
import type { Days } from "./days";
import { longWalkLimit, type Factor, type FactorContext } from "./patterns";

/** Everything this dog's log holds that could be compared with an outcome. */
export function factorsOf(days: Days, medicationDays: Map<string, Set<Day>>, today: Day, from: Day): Factor[] {
  const ingredients = new Set<string>();
  const foods = new Set<string>();
  for (const d of days.values()) {
    if (d.day < from || d.day > today) continue;
    for (const i of d.food?.ingredients ?? []) ingredients.add(i);
    for (const f of d.food?.foods ?? []) foods.add(f);
  }
  const meds = [...medicationDays].filter(([, set]) => [...set].some((d) => d >= from && d <= today)).map(([id]) => id);
  return [
    ...[...ingredients].map((id): Factor => ({ kind: "ingredient", id })),
    ...meds.map((id): Factor => ({ kind: "medication", id })),
    ...[...foods].map((id): Factor => ({ kind: "food", id })),
    { kind: "longWalk", id: "longWalk" },
    { kind: "treats", id: "treats" },
    { kind: "looseStool", id: "looseStool" },
  ];
}

export function factorContext(days: Days, medicationDays: Map<string, Set<Day>>, treatLimit: number): FactorContext {
  let firstDay = "9999-12-31";
  for (const d of days.keys()) if (d < firstDay) firstDay = d;
  return { days, medicationDays, longWalk: longWalkLimit(days), treatLimit, firstDay };
}
