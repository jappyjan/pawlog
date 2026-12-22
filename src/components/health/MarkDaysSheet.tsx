import { useTranslation } from "react-i18next";
import { Sheet } from "../Sheet";
import { MarkDay } from "../MarkDay";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { addDays } from "../../lib/analysis/dates";
import { dayLong, num } from "../../lib/labels";
import { SUMMARY_DAYS } from "../../lib/analysis/thresholds";

/** The last 28 days with what was logged, to mark the complete ones. */
export function MarkDaysSheet({ data, open, onClose }: { data: DogData; open: boolean; onClose: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t("marks.title")}>
      {open && (
        <>
          <p className="mb-2 text-sm text-muted">{t("marks.hint", { name: dog.name })}</p>
          <ul className="divide-y divide-line">
            {Array.from({ length: SUMMARY_DAYS }, (_, i) => addDays(data.today, -i)).map((day) => {
              const d = data.days.get(day);
              return (
                <li key={day} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold">{dayLong(day)}</span>
                    <span className="block text-sm text-muted">
                      {d?.food
                        ? [t("marks.meals", { count: d.food.meals }), t("marks.kcal", { kcal: num(d.food.kcal) }), d.food.unknownKcal && t("marks.unknownKcal")].filter(Boolean).join(" · ")
                        : t("marks.noMeals")}
                    </span>
                  </span>
                  <MarkDay day={day} marked={!!d?.marked} hasMeals={!!d?.food} short />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
