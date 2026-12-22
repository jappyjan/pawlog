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

/** How many days could not be used, or may be missing food. */
export function PatternNotes({ row }: { row: PatternRow }) {
  const { t } = useTranslation();
  return (
    <>
      {row.leftOut > 0 && <p>{t("patterns.leftOut", { count: row.leftOut })}</p>}
      {row.unmarked > 0 && (row.factor.kind === "ingredient" || row.factor.kind === "food") && <p>{t("patterns.unmarked", { count: row.unmarked })}</p>}
    </>
  );
}
