import { useState } from "react";
import { useMutation } from "convex/react";
import { Plus, Tag } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Sheet } from "../Sheet";
import { FoodSheet } from "../FoodSheet";
import { IngredientPicker } from "../IngredientPicker";
import { useToast } from "../Toast";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { usedUnknown } from "../../lib/analysis/summary";
import type { FoodInfo } from "../../lib/analysis/types";
import { errorMessage } from "../../lib/format";

/** Foods this dog eats whose ingredients nobody knows yet, most used first, with a way to fix each. */
export function Untagged({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [tagging, setTagging] = useState<FoodInfo | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { untagged, unlisted } = usedUnknown(data.entries, data.foodIndex);
  if (!untagged.length && !unlisted.length && !tagging && adding === null) return null;
  const limit = showAll ? Infinity : 4;

  return (
    <div className="rounded-xl bg-bg p-3">
      {untagged.length > 0 && (
        <>
          <h3 className="text-sm font-bold">{t("untagged.title")}</h3>
          <p className="text-xs text-muted">{t("untagged.hint", { name: dog.name })}</p>
          <ul className="divide-y divide-line">
            {untagged.slice(0, limit).map(({ food, uses }) => (
              <li key={food.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold">
                    {food.name} {food.deleted && <span className="font-normal text-muted">({t("untagged.deleted")})</span>}
                  </span>
                  <span className="text-xs text-muted">{t("untagged.uses", { count: uses })}</span>
                </span>
                <button type="button" className="chip shrink-0 text-xs" onClick={() => setTagging(food)}>
                  <Tag className="size-3.5" aria-hidden /> {t("untagged.add")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {unlisted.length > 0 && (
        <>
          <h3 className="mt-2 text-sm font-bold">{t("untagged.unlisted")}</h3>
          <ul className="divide-y divide-line">
            {unlisted.slice(0, limit).map((u) => (
              <li key={u.name} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold">{u.name}</span>
                  <span className="text-xs text-muted">{t("untagged.uses", { count: u.uses })}</span>
                </span>
                <button type="button" className="chip shrink-0 text-xs" onClick={() => setAdding(u.name)}>
                  <Plus className="size-3.5" aria-hidden /> {t("untagged.addFood")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!showAll && Math.max(untagged.length, unlisted.length) > 4 && (
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setShowAll(true)}>
          {t("switches.showAll", { n: untagged.length + unlisted.length })}
        </button>
      )}
      <Sheet open={tagging !== null} onClose={() => setTagging(null)} title={t("food.tagTitle", { name: tagging?.name ?? "" })}>
        {tagging && <TagForm key={tagging.id} food={tagging} onDone={() => setTagging(null)} />}
      </Sheet>
      <FoodSheet open={adding !== null} onClose={() => setAdding(null)} initialName={adding ?? undefined} />
    </div>
  );
}

export function TagForm({ food, onDone }: { food: FoodInfo; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const save = useMutation(api.foods.setIngredients);
  const [value, setValue] = useState(food.ingredients);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await save({ foodId: food.id as Id<"foods">, ingredients: value ?? null });
          toast({ text: t("common.saved") });
          onDone();
        } catch (err) {
          toast({ text: errorMessage(err), error: true });
        }
      }}
    >
      <IngredientPicker value={value} onChange={setValue} allowNone legend={t("food.ingredients")} hint={t("food.ingredientsHint")} />
      <button className="btn-primary w-full">{t("common.save")}</button>
    </form>
  );
}
