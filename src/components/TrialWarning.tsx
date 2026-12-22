import { CircleHelp, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FoodCheck } from "../lib/analysis/trial";
import { ingredientList } from "../lib/labels";

/** Says that food breaks the running trial, or that nobody can tell. Never blocks. */
export function TrialWarning({ check, compact }: { check: FoodCheck | null; compact?: boolean }) {
  const { t } = useTranslation();
  if (!check) return null;
  const unknown = check.unknown.filter(Boolean);
  return (
    <span className={`block space-y-1 ${compact ? "text-xs" : "text-sm"}`} role="status">
      {check.breaks.length > 0 && (
        <span className="flex items-start gap-1.5 rounded-lg bg-red-500/10 px-2 py-1 font-semibold text-red-700 dark:text-red-300">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{t("trial.breaks", { what: ingredientList([...new Set(check.breaks.flatMap((b) => b.ingredients))]) })}</span>
        </span>
      )}
      {check.unknown.length > 0 && (
        <span className="flex items-start gap-1.5 rounded-lg bg-amber-500/15 px-2 py-1 text-amber-800 dark:text-amber-200">
          <CircleHelp className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            {t("trial.unknown")}
            {!compact && unknown.length > 0 && `: ${unknown.join(", ")}`}
          </span>
        </span>
      )}
    </span>
  );
}
