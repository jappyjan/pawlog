import { useTranslation } from "react-i18next";
import type { PatternRow } from "../lib/analysis/patterns";
import { num, percent } from "../lib/labels";

/** Both averages of a comparison, each with its number of days. */
export function PatternNumbers({ row }: { row: PatternRow }) {
  const { t } = useTranslation();
  return (
    <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
      {(["with", "without"] as const).map((side) => {
        const g = row[side];
        return (
          <div key={side} className="min-w-0 rounded-lg bg-bg px-2 py-1.5">
            <dt className="text-xs text-muted">{t(`patterns.${side}`)}</dt>
            <dd className="break-words font-semibold tabular-nums">
              {g.avg === null
                ? "–"
                : row.outcome.kind === "stool"
                  ? t("patterns.score", { avg: num(g.avg, 1), loose: percent(g.loose ?? 0) })
                  : t("patterns.ofThree", { avg: num(g.avg, 1) })}
            </dd>
            <dd className="text-xs text-muted">{t("patterns.days", { count: g.n })}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Whether days with the factor were worse than days without. */
export function isWorse(row: PatternRow): boolean {
  const { with: a, without: b } = row;
  if (a.avg === null || b.avg === null) return false;
  if (row.outcome.kind === "behaviour") return a.avg > b.avg;
  if (a.loose !== b.loose) return a.loose! > b.loose!;
  return Math.abs(a.avg - 2.5) > Math.abs(b.avg - 2.5);
}
