import { useState } from "react";
import { Plus, Target } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { QuestionCard } from "./shared";
import { GoalsSheet } from "../GoalsSheet";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { addDays, diffDays } from "../../lib/analysis/dates";
import { weighDays, weightVerdict, type WeightVerdict } from "../../lib/analysis/weight";
import { WEIGHT_GAP_DAYS } from "../../lib/analysis/thresholds";
import { axis, tooltipStyle } from "../../lib/chart";
import { dayFull, dayShort, num } from "../../lib/labels";
import { goalOf, rangeText, rateText } from "./goal";

export function WeightCard({ data, onWeighIn }: { data: DogData; onWeighIn: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [goals, setGoals] = useState(false);
  const goal = goalOf(dog);
  const weighins = weighDays(data.days, data.from);
  const v = weightVerdict(weighins, goal, data.today);

  return (
    <QuestionCard
      question={t("weightCard.q", { name: dog.name })}
      sub={[goal.direction && t(`goals.${goal.direction}`), rangeText(goal)].filter(Boolean).join(" · ") || undefined}
      answer={<Answer v={v} />}
    >
      {v.perWeekKg !== null && v.trend !== "flat" && (
        <p className="mt-1 text-sm font-semibold tabular-nums">{rateText(v.perWeekKg, v.perWeekShare!)}</p>
      )}
      {v.latest && <p className="text-sm text-muted">{t("weightCard.latest", { kg: num(v.latest.kg, 1), date: dayFull(v.latest.day) })}</p>}
      {weighins.length > 1 && <Chart data={data} v={v} />}
      {v.latest && (
        <p className="mt-1 text-xs text-muted">
          {t("weightCard.basis", { count: v.count })}
          {v.trend !== "unknown" && ` ${t("weightCard.dashed")}`}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-soft flex-1 py-2 text-sm" onClick={onWeighIn}>
          <Plus className="size-4" /> {t("health.weighIn")}
        </button>
        <button type="button" className="btn-ghost flex-1 border border-line py-2 text-sm" onClick={() => setGoals(true)}>
          <Target className="size-4" /> {goal.direction || rangeText(goal) ? t("goals.edit") : t("goals.set")}
        </button>
      </div>
      <GoalsSheet open={goals} onClose={() => setGoals(false)} />
    </QuestionCard>
  );
}

function Answer({ v }: { v: WeightVerdict }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const name = dog.name;
  const lines: string[] = [];
  switch (v.state) {
    case "none":
    case "fewData":
      lines.push(t(`weightCard.${v.state}`, { name }));
      break;
    case "noGoal":
      lines.push(t(v.trend === "rising" ? "weightCard.noGoalRising" : v.trend === "falling" ? "weightCard.noGoalFalling" : "weightCard.noGoalFlat", { name }));
      break;
    case "onTrack":
      lines.push(t(v.position === null ? "weightCard.onTrackNoRange" : "weightCard.onTrack", { name }));
      if (v.etaDay) lines.push(t("weightCard.eta", { name, date: dayFull(v.etaDay) }));
      else if (v.overAYear) lines.push(t("weightCard.etaLong"));
      break;
    case "drifting":
      lines.push(t(v.trend === "rising" ? "weightCard.driftingUp" : "weightCard.driftingDown", { name }));
      break;
    case "past":
      lines.push(t(v.position === "below" ? "weightCard.pastBelow" : "weightCard.pastAbove", { name }));
      break;
    default:
      lines.push(t(`weightCard.${v.state}`, { name }));
  }
  if (v.vet) lines.push(t(`weightCard.${v.vet}`, { name }));
  return (
    <>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </>
  );
}

/** Weigh-ins of the loaded months, the goal range and the recent trend continued. */
function Chart({ data, v }: { data: DogData; v: WeightVerdict }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const weighins = weighDays(data.days, data.from);
  const first = weighins[0].day;
  const x = (day: string) => diffDays(first, day);
  type Row = { x: number; kg?: number | null; projected?: number };
  const rows: Row[] = [];
  weighins.forEach((w, i) => {
    // No line across a long stretch without weighing.
    if (i && diffDays(weighins[i - 1].day, w.day) > WEIGHT_GAP_DAYS) rows.push({ x: x(w.day) - 1, kg: null });
    rows.push({ x: x(w.day), kg: Math.round(w.kg * 100) / 100 });
  });
  if (v.perWeekKg !== null && v.currentKg !== null) {
    const ahead = v.etaDays !== null && !v.overAYear ? Math.min(v.etaDays, 84) : 56;
    const last = v.latest!.day;
    rows[rows.length - 1].projected = Math.round(v.currentKg * 100) / 100;
    rows.push({ x: x(addDays(last, ahead)), projected: Math.round((v.currentKg + (v.perWeekKg * ahead) / 7) * 100) / 100 });
  }
  const values = rows.flatMap((r) => [r.kg, r.projected]).filter((n): n is number => typeof n === "number");
  const bounds = [...values, dog.goalWeightMinKg, dog.goalWeightMaxKg].filter((n): n is number => n !== undefined);
  // Evenly spaced ticks that end on the domain.
  const low = Math.floor(Math.min(...bounds) - 0.5);
  const high = Math.ceil(Math.max(...bounds) + 0.5);
  const step = Math.max(1, Math.ceil((high - low) / 4));
  const ticks = Array.from({ length: Math.ceil((high - low) / step) + 1 }, (_, i) => low + i * step);
  const domain: [number, number] = [low, ticks.at(-1)!];
  const hasRange = dog.goalWeightMinKg !== undefined || dog.goalWeightMaxKg !== undefined;
  const label = (n: number) => dayShort(addDays(first, n));

  return (
    <>
      <div className="mt-3 h-48" role="group" aria-label={t("weightCard.chart", { from: num(weighins[0].kg, 1), to: num(weighins.at(-1)!.kg, 1) })}>
        <ResponsiveContainer>
          <LineChart aria-label={t("weightCard.chart", { from: num(weighins[0].kg, 1), to: num(weighins.at(-1)!.kg, 1) })} data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            {hasRange && <ReferenceArea y1={dog.goalWeightMinKg ?? domain[0]} y2={dog.goalWeightMaxKg ?? domain[1]} fill="#10b981" fillOpacity={0.15} />}
            <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} tickFormatter={label} tickCount={4} {...axis} />
            <YAxis domain={domain} ticks={ticks} allowDecimals={false} tickFormatter={(n) => num(Number(n))} {...axis} />
            <Tooltip {...tooltipStyle} labelFormatter={(n) => label(Number(n))} formatter={(n, name) => [`${num(Number(n), 1)} kg`, name]} />
            <Line name={t("weightCard.measured")} dataKey="kg" stroke="var(--color-brand)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-brand)", stroke: "var(--color-card)" }} isAnimationActive={false} />
            <Line name={t("weightCard.projection")} dataKey="projected" stroke="var(--color-brand)" strokeWidth={2} strokeDasharray="5 5" dot={false} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {hasRange && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <span className="inline-block h-3 w-4 rounded-sm border border-emerald-600 bg-emerald-500/20" aria-hidden /> {t("weightCard.range")}: {rangeText(goalOf(dog))}
        </p>
      )}
    </>
  );
}
