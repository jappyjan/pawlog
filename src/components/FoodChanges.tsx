import { useState } from "react";
import { useMutation } from "convex/react";
import { Pencil, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { FoodChangeSheet } from "./FoodChangeSheet";
import { useApp } from "../lib/app";
import type { DogData } from "../lib/useDogData";
import type { Marker } from "../lib/analysis/switches";
import { dayFull } from "../lib/labels";

/** Food switches found in the meals plus the ones added by hand. */
export function FoodChanges({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const dismiss = useMutation(api.foodChanges.dismiss);
  const remove = useMutation(api.foodChanges.remove);
  const [sheet, setSheet] = useState<{ marker?: Marker } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const list = data.switches;

  return (
    <section className="card p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="min-w-0 hyphens-auto break-words font-bold">{t("switches.title")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setSheet({})}>
          <Plus className="size-4" /> {t("switches.add")}
        </button>
      </div>
      {list.length === 0 && <p className="text-sm text-muted">{t("switches.empty")}</p>}
      <ul className="divide-y divide-line">
        {list.slice(0, showAll ? undefined : 3).map((s) => {
          const dismissed = s.source === "detected" && s.dismissedId;
          return (
            <li key={s.source === "manual" ? s.id : `${s.day}:${s.key}`} className={`flex items-center justify-between gap-2 py-2.5 ${dismissed ? "opacity-60" : ""}`}>
              <span className="min-w-0">
                <span className="block break-words font-semibold">{s.previous ? t("switches.arrow", { from: s.previous, to: s.foodName }) : s.foodName}</span>
                <span className="block text-sm text-muted">
                  {s.approximate ? t("switches.approx", { date: dayFull(s.day) }) : dayFull(s.day)} · {t(s.source === "manual" ? "switches.manual" : "switches.detected")}
                  {dismissed && ` · ${t("switches.dismissed")}`}
                  {s.source === "manual" && s.note && ` · ${s.note}`}
                </span>
              </span>
              {s.source === "manual" ? (
                <button type="button" className="chip shrink-0 text-xs" onClick={() => setSheet({ marker: s })}>
                  <Pencil className="size-3.5" aria-hidden /> {t("switches.edit")}
                </button>
              ) : (
                <button
                  type="button"
                  className="chip shrink-0 text-xs"
                  onClick={() =>
                    void (s.dismissedId ? remove({ changeId: s.dismissedId as Id<"foodChanges"> }) : dismiss({ dogId: dog._id, day: s.day, key: s.key }))
                  }
                >
                  {t(s.dismissedId ? "switches.restore" : "switches.dismiss")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!showAll && list.length > 3 && (
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setShowAll(true)}>
          {t("switches.showAll", { n: list.length })}
        </button>
      )}
      <FoodChangeSheet open={sheet !== null} onClose={() => setSheet(null)} marker={sheet?.marker} />
    </section>
  );
}
