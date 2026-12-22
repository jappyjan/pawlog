import type { Entry, FoodInfo, Item } from "./types";

export type FoodIndex = { byId: Map<string, FoodInfo>; byName: Map<string, FoodInfo | null> };

export const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * Looks foods up by id, and by exact name for items logged without one. A name shared by
 * several foods is ambiguous (null), unless only one of them has not been deleted.
 */
export function indexFoods(foods: FoodInfo[]): FoodIndex {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const names = new Map<string, FoodInfo[]>();
  for (const f of foods) {
    const k = nameKey(f.name);
    names.set(k, [...(names.get(k) ?? []), f]);
  }
  const byName = new Map<string, FoodInfo | null>();
  for (const [k, list] of names) {
    const kept = list.filter((f) => !f.deleted);
    byName.set(k, kept.length === 1 ? kept[0] : kept.length === 0 && list.length === 1 ? list[0] : null);
  }
  return { byId, byName };
}

export function resolveItem(item: Item, foods: FoodIndex): FoodInfo | undefined {
  if (item.foodId) {
    const f = foods.byId.get(item.foodId);
    if (f) return f;
  }
  return foods.byName.get(nameKey(item.name)) ?? undefined;
}

/** Calories of an item: as stored, else derived from the food's current definition. Never written back. */
export function itemKcal(item: Item, food: FoodInfo | undefined): number | undefined {
  if (item.kcal !== undefined) return item.kcal;
  if (food?.kcalPer === undefined || item.qty === undefined || item.unit !== food.unit) return undefined;
  return Math.round(food.unit === "g" ? (item.qty * food.kcalPer) / 100 : item.qty * food.kcalPer);
}

export type MealCalories = {
  /** Sum of everything known: the stored total plus derived item calories. */
  total: number;
  treats: number;
  /** Something in this meal has no known calories (supplements excepted). */
  unknown: boolean;
};

export function mealCalories(e: Entry, foods: FoodIndex): MealCalories {
  const treatMeal = e.mealKind === "treat";
  if (!e.items?.length) {
    const total = e.kcal ?? 0;
    return { total, treats: treatMeal ? total : 0, unknown: e.kcal === undefined };
  }
  // A total stored without any item's calories already stands for the whole meal.
  const whole = e.kcal !== undefined && e.items.every((i) => i.kcal === undefined);
  let derived = 0;
  let treats = 0;
  let unknown = false;
  for (const item of e.items) {
    const food = resolveItem(item, foods);
    const kcal = itemKcal(item, food);
    if (kcal === undefined) {
      if (food?.kind !== "supplement") unknown = true;
      continue;
    }
    if (item.kcal === undefined) derived += kcal;
    if (treatMeal || food?.kind === "treat") treats += kcal;
  }
  if (whole) return { total: e.kcal!, treats: treatMeal ? e.kcal! : Math.min(e.kcal!, Math.round(treats)), unknown: false };
  const total = (e.kcal ?? 0) + Math.round(derived);
  return { total, treats: Math.min(total, Math.round(treats)), unknown };
}

/** Whether a food is a main food: not a treat or supplement, and not logged as a treat. */
export const isMainItem = (e: Entry, food: FoodInfo | undefined) =>
  e.mealKind !== "treat" && food?.kind !== "treat" && food?.kind !== "supplement";

/** A stable key for a food in an item: its id, or the typed name. */
export const foodKey = (item: Item, food: FoodInfo | undefined) => food?.id ?? `name:${nameKey(item.name)}`;
