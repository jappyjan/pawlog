import { useMutation } from "convex/react";
import { Check, CircleDashed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { useApp } from "../lib/app";
import { useToast } from "./Toast";
import { errorMessage } from "../lib/format";
import { dayShort } from "../lib/labels";
import type { Day } from "../lib/analysis/dates";

/** Marks a day's food as completely logged, or takes the mark back. */
export function MarkDay({ day, marked, hasMeals, short }: { day: Day; marked: boolean; hasMeals: boolean; short?: boolean }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const toast = useToast();
  const set = useMutation(api.dayMarks.set);
  return (
    <button
      type="button"
      aria-pressed={marked}
      aria-label={t(marked ? "marks.unmarkDay" : "marks.markDay", { day: dayShort(day) })}
      className={`chip shrink-0 text-xs ${marked ? "border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" : "text-muted"}`}
      onClick={async () => {
        // Without a meal the day really counts as nothing eaten.
        if (!marked && !hasMeals && !confirm(t("marks.confirmEmpty", { day: dayShort(day), name: dog.name }))) return;
        try {
          await set({ dogId: dog._id, day, on: !marked });
        } catch (e) {
          toast({ text: errorMessage(e), error: true });
        }
      }}
    >
      {marked ? <Check className="size-3.5" aria-hidden /> : <CircleDashed className="size-3.5" aria-hidden />}
      {marked ? t(short ? "marks.markedShort" : "marks.marked") : t(short ? "marks.markShort" : "marks.mark")}
    </button>
  );
}
