import { useState } from "react";
import { Link } from "react-router";
import { CalendarCheck, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { QuestionCard } from "./shared";
import { MarkDaysSheet } from "./MarkDaysSheet";
import { goalOf, rateText } from "./goal";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { addDays, dayOf, dayRange, startOfWeek } from "../../lib/analysis/dates";
import { averageIntake, feedingVerdict, feedingWindow, intakeBetween, treatLimit, type FeedingVerdict, type Intake } from "../../lib/analysis/feeding";
import { withoutCalories } from "../../lib/analysis/summary";
import { weighDays, weightVerdict, type WeightVerdict } from "../../lib/analysis/weight";
import { axis, tooltipStyle } from "../../lib/chart";
import { dayShort, num, percent } from "../../lib/labels";

export function FeedingCard({ data, onAddMeal }: { data: DogData; onAddMeal: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [marking, setMarking] = useState(false);
  const { days, today } = data;
  const window = feedingWindow(days, today);
  const intake = intakeBetween(days, window.from, window.to, today);
  const weight = weightVerdict(weighDays(days, data.from), goalOf(dog), today);
  const verdict = feedingVerdict({ direction: dog.goalDirection, trend: weight.trend, position: weight.position, intake, goal: dog.kcalGoalPerDay });
  const limit = treatLimit(dog.treatLimitPct);
  const missing = intake.excludedUnknown
    ? withoutCalories(
        data.entries.filter((e) => {
          const day = dayOf(e.at, data.timeZone);
          return day >= window.from && day <= window.to;
        }),
        data.foodIndex,
      )
    : [];

  return (
    <QuestionCard question={t("feeding.q")} answer={<Answer verdict={verdict} intake={intake} weight={weight} />}>
      {intake.avg !== null && (
        <p className="mt-2 tabular-nums">
          <span className="text-2xl font-extrabold">{t("feeding.perDay", { kcal: num(intake.avg) })}</span>
          {dog.kcalGoalPerDay ? <span className="text-sm text-muted"> · {t("feeding.goalLine", { kcal: num(dog.kcalGoalPerDay) })}</span> : null}
        </p>
      )}
      {intake.treatShare !== null && <p className="text-sm text-muted">{t("feeding.treatShare", { share: percent(intake.treatShare), limit: percent(limit) })}</p>}
      <Chart data={data} />
      <div className="mt-2 space-y-1 text-xs text-muted">
        {/* Without enough days the answer above already says so; here only the count is left. */}
        {intake.days.length > 0 && <p>{t(intake.avg === null ? "feeding.basisFew" : intake.mode === "marked" ? "feeding.basisMarked" : "feeding.basisEstimate", { count: intake.days.length })}</p>}
        {intake.excludedUnknown > 0 && (
          <p>
            {t("feeding.excluded", { count: intake.excludedUnknown })}{" "}
            {missing.length > 0 && `${t("feeding.without", { list: missing.slice(0, 5).join(", ") + (missing.length > 5 ? " …" : "") })} `}
            <Link to="/food" className="font-semibold text-brand">{t("feeding.fixFoods")}</Link>
          </p>
        )}
        {intake.uneatenDays > 0 && <p>{t("feeding.uneaten", { count: intake.uneatenDays })}</p>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-soft flex-1 py-2 text-sm" onClick={onAddMeal}>
          <Plus className="size-4" /> {t("events.meal")}
        </button>
        <button type="button" className="btn-ghost flex-1 border border-line py-2 text-sm" onClick={() => setMarking(true)}>
          <CalendarCheck className="size-4" /> {t("feeding.markDays")}
        </button>
      </div>
      <MarkDaysSheet data={data} open={marking} onClose={() => setMarking(false)} />
    </QuestionCard>
  );
}

function Answer({ verdict, intake, weight }: { verdict: FeedingVerdict; intake: Intake; weight: WeightVerdict }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const name = dog.name;
  const kcal = intake.avg === null ? "" : num(Math.round(intake.avg / 10) * 10);
  const lines: string[] = [];
  switch (verdict.answer) {
    case "right":
      lines.push(
        weight.trend === "flat"
          ? t("feeding.rightSteady", { kcal, name })
          : t("feeding.right", { kcal, rate: rateText(weight.perWeekKg!, weight.perWeekShare!) }),
      );
      if (verdict.goalIsEstimate) lines.push(t("feeding.goalEstimate"));
      break;
    case "paper": {
      const what = verdict.vsGoal
        ? t(`feeding.${verdict.vsGoal}`)
        : intake.mode === "estimate"
          ? t("feeding.atLeast", { kcal })
          : t("feeding.noKcalGoal");
      lines.push(t("feeding.paper", { what }));
      if (!dog.goalDirection) lines.push(t("feeding.needGoalToo"));
      break;
    }
    case "weightOnly":
      if (weight.trend !== "unknown")
        lines.push(t(weight.trend === "rising" ? "feeding.weightOnlyRising" : weight.trend === "falling" ? "feeding.weightOnlyFalling" : "feeding.weightOnlyFlat", { name }));
      lines.push(t(dog.goalDirection ? "feeding.needKcal" : "feeding.needGoal"));
      break;
    case "noData":
      lines.push(t("feeding.noData", { name }));
      if (!dog.goalDirection) lines.push(t("feeding.needGoalToo"));
      break;
    default:
      lines.push(t(`feeding.${verdict.answer}`, { name }));
  }
  if (verdict.vet) lines.push(t("feeding.vet"));
  return (
    <>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </>
  );
}

/** Calories per day, averaged by week: marked days where a week has any, otherwise an estimate. */
function Chart({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const { days, today } = data;
  const first = addDays(startOfWeek(today), -11 * 7);
  const rows = Array.from({ length: 12 }, (_, i) => {
    const week = addDays(first, i * 7);
    const { avg, treats, n, estimate } = averageIntake(days, dayRange(week, addDays(week, 6)), today);
    return { week, meals: avg === null ? null : Math.round(avg - treats!), treats: treats === null ? null : Math.round(treats), estimate, n };
  });
  // Days marked without meals alone would leave an empty frame.
  if (rows.every((r) => !r.meals && !r.treats)) return null;
  const goal = dog.kcalGoalPerDay;

  return (
    <>
      <div className="mt-3 h-40" role="group" aria-label={t("feeding.chart")}>
        <ResponsiveContainer>
          <BarChart aria-label={t("feeding.chart")} data={rows} margin={{ top: 8, right: 0, bottom: 0, left: -16 }} barCategoryGap={3}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="week" tickFormatter={(w: string) => dayShort(w)} interval="preserveStartEnd" minTickGap={16} {...axis} />
            <YAxis allowDecimals={false} domain={[0, (max: number) => Math.ceil(Math.max(max, goal ?? 0) / 100) * 100]} {...axis} />
            <Tooltip {...tooltipStyle} itemStyle={{ color: "var(--color-ink)" }} labelFormatter={(w, items) => [t("feeding.weekOf", { date: dayShort(String(w)) }), items[0] && t("patterns.days", { count: items[0].payload.n })].filter(Boolean).join(" · ")} formatter={(v, name) => [`${num(Number(v))} kcal`, name]} />
            {goal ? <ReferenceLine y={goal} stroke="var(--color-ink)" strokeDasharray="5 4" /> : null}
            <Bar name={t("feeding.meals")} dataKey="meals" stackId="kcal" fill="#f97316" isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.week} fillOpacity={r.estimate ? 0.45 : 1} />
              ))}
            </Bar>
            <Bar name={t("feeding.treats")} dataKey="treats" stackId="kcal" fill="#7c3aed" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.week} fillOpacity={r.estimate ? 0.45 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[#f97316]" aria-hidden /> {t("feeding.meals")}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[#7c3aed]" aria-hidden /> {t("feeding.treats")}
        </li>
        {goal ? (
          <li className="flex items-center gap-1.5">
            <span className="w-3 border-t-2 border-dashed border-ink" aria-hidden /> {t("feeding.goalLine", { kcal: num(goal) })}
          </li>
        ) : null}
        {rows.some((r) => r.estimate) && <li>{t("feeding.estimate")}</li>}
      </ul>
    </>
  );
}
