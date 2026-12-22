import type { Dog } from "../../lib/app";
import type { Goal } from "../../lib/analysis/weight";
import i18n from "../../i18n";
import { num } from "../../lib/labels";

export const goalOf = (dog: Dog): Goal => ({ direction: dog.goalDirection, minKg: dog.goalWeightMinKg, maxKg: dog.goalWeightMaxKg });

const kg = (n: number) => num(n, n % 1 ? 1 : 0);

export function rangeText({ minKg, maxKg }: Goal) {
  if (minKg !== undefined && maxKg !== undefined) return i18n.t("goals.rangeBoth", { min: kg(minKg), max: kg(maxKg) });
  if (minKg !== undefined) return i18n.t("goals.rangeMin", { min: kg(minKg) });
  if (maxKg !== undefined) return i18n.t("goals.rangeMax", { max: kg(maxKg) });
  return null;
}
