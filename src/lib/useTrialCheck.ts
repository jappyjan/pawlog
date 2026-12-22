import { useCallback, useMemo } from "react";
import { useAllFoods, useHouseholdDay, useTrials } from "./useDogData";
import { dayOf } from "./analysis/dates";
import { indexFoods } from "./analysis/foods";
import { checkItems, coversDay, type FoodCheck } from "./analysis/trial";
import type { Item } from "./analysis/types";
import { ingredientList } from "./labels";
import { useTranslation } from "react-i18next";

/**
 * What logging these items at `at` means for the dog's food trial; null when no trial covers
 * that day or nothing is worth saying. Warns only, logging is never blocked.
 */
export function useTrialCheck() {
  const trials = useTrials();
  const running = !!trials?.length;
  const foods = useAllFoods(!running);
  const { timeZone, today } = useHouseholdDay();
  const index = useMemo(() => indexFoods(foods ?? []), [foods]);
  return useCallback(
    (items: Item[] | undefined, at: number = Date.now()): FoodCheck | null => {
      if (!foods || !Number.isFinite(at)) return null;
      const day = dayOf(at, timeZone);
      // Once a trial is over, its last day no longer warns.
      const trial = trials?.find((t) => coversDay(t, day, today) && (t.status === "active" || day !== t.endedOn));
      if (!trial) return null;
      const check = items?.length ? checkItems(trial, items, index, day) : { breaks: [], unknown: [""] };
      return check.breaks.length || check.unknown.length ? check : null;
    },
    [trials, foods, index, timeZone, today],
  );
}

/** The same warnings as one line of text, for toasts. */
export function useTrialWarningText() {
  const { t } = useTranslation();
  return useCallback(
    (check: FoodCheck | null) =>
      check
        ? [
            check.breaks.length && `⚠️ ${t("trial.breaks", { what: ingredientList([...new Set(check.breaks.flatMap((b) => b.ingredients))]) })}`,
            check.unknown.length && `❔ ${t("trial.unknown")}`,
          ]
            .filter(Boolean)
            .join(" · ")
        : undefined,
    [t],
  );
}
