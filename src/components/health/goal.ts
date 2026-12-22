import type { Dog } from "../../lib/app";
import type { Goal } from "../../lib/analysis/weight";
import i18n from "../../i18n";
import { num, signed } from "../../lib/labels";

export const goalOf = (dog: Dog): Goal => ({ direction: dog.goalDirection, minKg: dog.goalWeightMinKg, maxKg: dog.goalWeightMaxKg });

const kg = (n: number) => num(n, n % 1 ? 1 : 0);

export function rangeText({ minKg, maxKg }: Goal) {
  if (minKg !== undefined && maxKg !== undefined) return i18n.t("goals.rangeBoth", { min: kg(minKg), max: kg(maxKg) });
  if (minKg !== undefined) return i18n.t("goals.rangeMin", { min: kg(minKg) });
  if (maxKg !== undefined) return i18n.t("goals.rangeMax", { max: kg(maxKg) });
  return null;
}

/** "−120 g a week (−0.4%)" */
export const rateText = (perWeekKg: number, perWeekShare: number) =>
  i18n.t("weightCard.rate", { grams: signed(Math.round((perWeekKg * 1000) / 10) * 10), pct: `${signed(perWeekShare * 100, 1)}%` });
