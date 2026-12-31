import { dayOf, type Day } from "./dates";
import { foodKey, indexFoods, mealCalories, resolveItem, type FoodIndex } from "./foods";
import { isLooseScore, stoolScoreOf, stoolWarning } from "./stool";
import type { BehaviourEntry, Entry, FoodInfo, Mark } from "./types";
import { RATES } from "./vitals";

export type DayFood = {
  /** At least one meal or treat is logged. */
  logged: boolean;
  meals: number;
  kcal: number;
  treatKcal: number;
  unknownKcal: boolean;
  /** Food keys eaten (refused meals excluded). */
  foods: Set<string>;
  /** Ingredients eaten (refused meals excluded). */
  ingredients: Set<string>;
  /** Every item of every meal resolves to a tagged food. */
  known: boolean;
};

export type DayData = {
  day: Day;
  entries: number;
  behaviour: Map<string, number>;
  stool?: { sum: number; n: number; loose: boolean };
  poops: number;
  pees: number;
  warnings: number;
  weight?: { sum: number; n: number };
  breathing?: { sum: number; n: number };
  pulse?: { sum: number; n: number };
  /** `durations` holds the minutes of the walks that have any. */
  walk?: { n: number; durations: number[] };
  food?: DayFood;
  marked: boolean;
};

export type Days = Map<Day, DayData>;

export type BuildInput = {
  entries: Entry[];
  behaviours: BehaviourEntry[];
  foods: FoodInfo[];
  marks: Mark[];
  timeZone: string;
  today: Day;
};

/** Every calendar day with anything on it. Entries dated in the future are ignored. */
export function buildDays({ entries, behaviours, foods, marks, timeZone, today }: BuildInput): Days {
  const index = indexFoods(foods);
  const days: Days = new Map();
  const at = (day: Day) => {
    let d = days.get(day);
    if (!d) {
      d = { day, entries: 0, behaviour: new Map(), poops: 0, pees: 0, warnings: 0, marked: false };
      days.set(day, d);
    }
    return d;
  };

  for (const e of entries) {
    const day = dayOf(e.at, timeZone);
    if (day > today) continue;
    const d = at(day);
    d.entries++;
    if (e.type === "walk") {
      d.walk ??= { n: 0, durations: [] };
      d.walk.n++;
      if (e.durationMin !== undefined) d.walk.durations.push(e.durationMin);
    }
    if (e.type === "pee" || e.pee) d.pees++;
    if (e.type === "poop" || e.poop) {
      d.poops++;
      const score = stoolScoreOf(e);
      if (score !== undefined) {
        d.stool ??= { sum: 0, n: 0, loose: false };
        d.stool.sum += score;
        d.stool.n++;
        d.stool.loose ||= isLooseScore(score);
      }
      if (stoolWarning(e)) d.warnings++;
    }
    if (e.type === "weight" && e.weightKg !== undefined) {
      d.weight ??= { sum: 0, n: 0 };
      d.weight.sum += e.weightKg;
      d.weight.n++;
    }
    for (const rate of RATES) {
      const n = e.vitals?.[rate];
      if (n === undefined) continue;
      const r = (d[rate] ??= { sum: 0, n: 0 });
      r.sum += n;
      r.n++;
    }
    if (e.type === "meal") addMeal(d, e, index);
  }

  for (const b of behaviours) {
    const day = dayOf(b.at, timeZone);
    if (day > today) continue;
    const d = at(day);
    d.behaviour.set(b.behaviourId, Math.max(d.behaviour.get(b.behaviourId) ?? 0, b.severity));
  }

  for (const m of marks) if (m.day <= today) at(m.day).marked = true;

  return days;
}

function addMeal(d: DayData, e: Entry, index: FoodIndex) {
  const f = (d.food ??= {
    logged: true,
    meals: 0,
    kcal: 0,
    treatKcal: 0,
    unknownKcal: false,
    foods: new Set<string>(),
    ingredients: new Set<string>(),
    known: true,
  });
  const c = mealCalories(e, index);
  f.meals++;
  f.kcal += c.total;
  f.treatKcal += c.treats;
  f.unknownKcal ||= c.unknown;
  if (!e.items?.length) f.known = false;
  for (const item of e.items ?? []) {
    const food = resolveItem(item, index);
    if (food?.ingredients === undefined) f.known = false;
    if (e.appetite === "none") continue;
    f.foods.add(foodKey(item, food));
    for (const i of food?.ingredients ?? []) f.ingredients.add(i);
  }
}
