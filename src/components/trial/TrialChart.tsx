import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { addDays, dayRange, type Day } from "../../lib/analysis/dates";
import { metricValue, stat } from "../../lib/analysis/metrics";
import { baselineSpan, trialEnd, type Trial } from "../../lib/analysis/trial";
import type { TrialMetric } from "../../lib/analysis/trialCompare";
import { axis, tooltipStyle } from "../../lib/chart";
import { dayFull, dayShort, num } from "../../lib/labels";

/** One metric as weekly averages, from the baseline to the end of the trial. */
export function TrialChart({ data, trial, metric }: { data: DogData; trial: Trial; metric: TrialMetric }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const name = metric.kind === "stool" ? t("factor.stool") : (data.behaviours.find((b) => b._id === metric.id)?.name ?? "");
  const end = trialEnd(trial, data.today);
  const title = t(trial.status === "active" ? "trial.chart" : "trial.chartPast", { name });
  // Weeks count from the trial's start, so no bar mixes before and during.
  const rows: { from: Day; avg: number | null; n: number; during: boolean }[] = [];
  let skipped = false;
  for (let from = baselineSpan(trial).from; from <= end; from = addDays(from, 7)) {
    // Outside the trial page only the latest weeks of a long trial are loaded.
    if (from >= trial.start && from < data.from) {
      skipped = true;
      continue;
    }
    const last = addDays(from, 6);
    const s = stat(dayRange(from, last > end ? end : last).map((d) => metricValue(data.days.get(d), metric)));
    rows.push({ from, avg: s.avg === null ? null : Math.round(s.avg * 10) / 10, n: s.n, during: from >= trial.start });
  }
  if (!rows.some((r) => r.n)) return null;
  const domain: [number, number] = metric.kind === "stool" ? [1, 7] : [0, 3];
  return (
    <figure className="mt-3">
      <figcaption className="text-sm font-semibold text-muted">{title}</figcaption>
      <div className="h-32" role="group" aria-label={`${title}. ${rows.map((r) => `${dayShort(r.from)}: ${r.avg === null ? "–" : num(r.avg, 1)}`).join(", ")}`}>
        <ResponsiveContainer>
          <BarChart aria-label={title} data={rows} margin={{ top: 8, right: 0, bottom: 0, left: -32 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="from" tickFormatter={dayShort} minTickGap={24} {...axis} />
            <YAxis domain={domain} allowDecimals={false} allowDataOverflow {...axis} />
            <Tooltip {...tooltipStyle} labelFormatter={(d) => dayShort(String(d))} formatter={(v, _n, p) => [`${num(Number(v), 1)} · ${t("patterns.days", { count: p.payload.n })}`, dog.name]} />
            <Bar dataKey="avg" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {rows.map((r) => (
                // Outlined against filled, so before and during differ without colour.
                <Cell key={r.from} fill={r.during ? "var(--color-brand)" : "var(--color-card)"} stroke={r.during ? undefined : "var(--color-muted)"} strokeWidth={1.5} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-muted">
        {t("trial.chartHint")}
        {skipped && ` ${t("trial.chartSkips", { date: dayFull(rows.find((r) => r.during)?.from ?? end) })}`}
      </p>
    </figure>
  );
}
