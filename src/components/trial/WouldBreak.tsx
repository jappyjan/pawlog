import { useState } from "react";
import { Plus, Tag } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Sheet } from "../Sheet";
import { FoodSheet } from "../FoodSheet";
import { TagForm } from "../health/Untagged";
import type { DogData } from "../../lib/useDogData";
import { wouldBreak, type Trial } from "../../lib/analysis/trial";
import type { FoodInfo } from "../../lib/analysis/types";
import { ingredientLabel, ingredientList } from "../../lib/labels";

/** Food eaten since the start that an "only these" trial does not cover, with one-tap fixes. */
export function WouldBreak({ data, trial, onAllow, className }: { data: DogData; trial: Trial; onAllow: (ingredients: string[]) => void; className: string }) {
  const { t } = useTranslation();
  const [tagging, setTagging] = useState<FoodInfo | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const rows = wouldBreak(trial, data.entries, data.foodIndex, data.timeZone, data.today);
  if (!rows.length && !tagging && adding === null) return null;
  return (
    <section className={className}>
      <h2 className="font-bold">{t("trial.wouldBreak")}</h2>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="min-w-0">
              <span className="block break-words text-sm font-semibold">{r.name}</span>
              <span className="block break-words text-xs text-muted">{r.bad ? ingredientList(r.bad) : t("trial.unknown")}</span>
            </span>
            {r.bad ? (
              <button type="button" className="chip text-xs" onClick={() => onAllow(r.bad!)}>
                {t("trial.allow", { what: r.bad.map(ingredientLabel).join(", ") })}
              </button>
            ) : r.food ? (
              <button type="button" className="chip text-xs" onClick={() => setTagging(r.food!)}>
                <Tag className="size-3.5" aria-hidden /> {t("trial.tagIt")}
              </button>
            ) : (
              <button type="button" className="chip text-xs" onClick={() => setAdding(r.name)}>
                <Plus className="size-3.5" aria-hidden /> {t("untagged.addFood")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Sheet open={tagging !== null} onClose={() => setTagging(null)} title={t("food.tagTitle", { name: tagging?.name ?? "" })}>
        {tagging && <TagForm key={tagging.id} food={tagging} onDone={() => setTagging(null)} />}
      </Sheet>
      <FoodSheet open={adding !== null} onClose={() => setAdding(null)} initialName={adding ?? undefined} />
    </section>
  );
}
