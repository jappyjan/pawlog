import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "./app";
import type { DogData } from "./useDogData";
import type { Factor, FactorContext } from "./analysis/patterns";
import { ingredientLabel, num, percent } from "./labels";
import { treatLimit } from "./analysis/feeding";

/** The name a compared factor goes by on screen. */
export function useFactorLabel(data: DogData, ctx: FactorContext) {
  const { dog } = useApp();
  const { t } = useTranslation();
  return useCallback(
    (f: Factor) => {
      switch (f.kind) {
        case "ingredient":
          return ingredientLabel(f.id);
        case "food": {
          const food = data.foodIndex.byId.get(f.id);
          return food?.name ?? (f.id.startsWith("name:") ? f.id.slice(5) : t("factor.unknownFood"));
        }
        case "medication":
          return data.medications.find((m) => m.id === f.id)?.name ?? t("factor.deletedMed");
        case "longWalk":
          return t("factor.longWalk", { min: ctx.longWalk === null ? "–" : num(ctx.longWalk) });
        case "treats":
          return t("factor.treats", { pct: percent(treatLimit(dog.treatLimitPct)) });
        case "looseStool":
          return t("factor.looseStool");
      }
    },
    [data, ctx, dog.treatLimitPct, t],
  );
}
