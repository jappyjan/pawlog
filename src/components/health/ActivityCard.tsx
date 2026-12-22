import { useTranslation } from "react-i18next";
import type { DogData } from "../../lib/useDogData";
import { activity } from "../../lib/analysis/summary";
import { addDays } from "../../lib/analysis/dates";
import type { Stat } from "../../lib/analysis/metrics";
import { MIN_DAYS_AVERAGE, SUMMARY_DAYS } from "../../lib/analysis/thresholds";
import { num, percent } from "../../lib/labels";
import { stoolMeta } from "../../lib/nutrition";

export function ActivityCard({ data }: { data: DogData }) {
  const { t } = useTranslation();
  const a = activity(data.days, { from: addDays(data.today, -(SUMMARY_DAYS - 1)), to: data.today });
  const enough = (s: Stat) => s.n >= MIN_DAYS_AVERAGE;
  const tile = (label: string, s: Stat, digits = 1) => ({ label, value: enough(s) ? num(s.avg!, digits) : "–", sub: s.n ? t("health.avgOfDays", { count: s.n }) : undefined });
  const tiles: { label: string; value: string; sub?: string; warn?: boolean }[] = [
    tile(t("health.walksPerDay"), a.walks),
    tile(t("health.walkMinPerDay"), a.minutes, 0),
    tile(t("health.poopsPerDay"), a.poops),
    { label: t("health.avgScore"), value: enough(a.score) ? num(a.score.avg!, 1) : "–", sub: enough(a.score) ? stoolMeta(Math.round(a.score.avg!))?.label : undefined },
    { label: t("health.ideal"), value: enough(a.score) ? percent(a.idealShare!) : "–" },
    { label: t("stool.check"), value: a.poops.n ? num(a.warnings) : "–", sub: a.warnings ? t("health.checkSub") : undefined, warn: a.warnings > 0 },
  ];
  return (
    <section className="card p-4">
      <h2 className="font-bold">{t("activityCard.title")}</h2>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        {tiles.map((x) => (
          <div key={x.label} className={`flex min-w-0 flex-col justify-center rounded-xl px-1 py-2 ${x.warn ? "bg-red-500/10" : "bg-bg"}`}>
            <dd className={`text-xl font-extrabold tabular-nums ${x.warn ? "text-red-600 dark:text-red-400" : ""}`}>{x.value}</dd>
            <dt className="hyphens-auto break-words text-xs text-muted">{x.label}</dt>
            {x.sub && <dd className="hyphens-auto break-words text-[11px] text-muted">{x.sub}</dd>}
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted">{t("activityCard.days", { count: a.score.n })}</p>
    </section>
  );
}
