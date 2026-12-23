import { addDays, diffDays, type Day } from "./dates";
import type { Days } from "./days";
import {
  FAST_LOSS_PER_WEEK,
  FLAT_PER_WEEK,
  MAX_ETA_DAYS,
  SUMMARY_DAYS,
  TREND_DAYS,
  TREND_MIN_SPAN,
  TREND_MIN_WEIGHINS,
  UNINTENDED_LOSS,
  WEIGHT_CHANGE_SHARE,
} from "./thresholds";

export type WeighDay = { day: Day; kg: number };
export type Trend = "rising" | "falling" | "flat" | "unknown";

/** Daily mean weight, oldest first. `from` leaves out a trial's baseline far before the range. */
export function weighDays(days: Days, from: Day = ""): WeighDay[] {
  return [...days.values()]
    .filter((d) => d.weight && d.day >= from)
    .map((d) => ({ day: d.day, kg: d.weight!.sum / d.weight!.n }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export type WeightTrend = {
  trend: Trend;
  /** Fitted change per week; null without a trend. */
  perWeekKg: number | null;
  /** As a share of body weight. */
  perWeekShare: number | null;
  /** Fitted weight at the last weigh-in, else the latest weigh-in. */
  currentKg: number | null;
  latest: WeighDay | null;
  count: number;
};

/** A straight line through the weigh-ins of the last eight weeks. */
export function weightTrend(weighins: WeighDay[], today: Day): WeightTrend {
  const all = weighins.filter((w) => w.day <= today);
  const latest = all.at(-1) ?? null;
  const from = addDays(today, -(TREND_DAYS - 1));
  const recent = all.filter((w) => w.day >= from);
  const none: WeightTrend = { trend: "unknown", perWeekKg: null, perWeekShare: null, currentKg: latest?.kg ?? null, latest, count: recent.length };
  if (recent.length < TREND_MIN_WEIGHINS || diffDays(recent[0].day, recent.at(-1)!.day) < TREND_MIN_SPAN) return none;
  const xs = recent.map((w) => diffDays(recent[0].day, w.day));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = recent.reduce((s, w) => s + w.kg, 0) / recent.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (recent[i].kg - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const currentKg = my + slope * (xs.at(-1)! - mx);
  const perWeekKg = slope * 7;
  const perWeekShare = perWeekKg / currentKg;
  const trend = Math.abs(perWeekShare) < FLAT_PER_WEEK ? "flat" : perWeekKg > 0 ? "rising" : "falling";
  return { trend, perWeekKg, perWeekShare, currentKg, latest, count: recent.length };
}

export type Direction = "lose" | "gain" | "maintain";
export type Goal = { direction?: Direction; minKg?: number; maxKg?: number };

export type Position = "below" | "in" | "above" | null;

export function positionIn(kg: number, { minKg, maxKg }: Goal): Position {
  if (minKg === undefined && maxKg === undefined) return null;
  if (minKg !== undefined && kg < minKg) return "below";
  if (maxKg !== undefined && kg > maxKg) return "above";
  return "in";
}

export type WeightState =
  | "none" // no weigh-ins at all
  | "fewData" // no trend yet
  | "noGoal"
  | "onTrack" // moving as wanted
  | "wrongWay"
  | "flat" // should move but does not
  | "inRange" // lose or gain: reached the range
  | "past" // lose or gain: beyond the range
  | "steady" // maintain: in range (or no range) and flat
  | "drifting"; // maintain: in range (or no range) but trending

export type WeightVerdict = WeightTrend & {
  state: WeightState;
  position: Position;
  /** What is left until the range is reached, whichever way the weight moves; null in it or without one. */
  toGoKg: number | null;
  /** Days from the last weigh-in until the range is reached; only when moving toward it. */
  etaDays: number | null;
  etaDay: Day | null;
  overAYear: boolean;
  /** Reaching the range: switching to "maintain" is worth suggesting. */
  suggestMaintain: boolean;
  /** Worth mentioning to the vet. */
  vet: "fastLoss" | "unintendedLoss" | null;
  ok: boolean | null;
};

/** With only the far end of the range set, a loss or gain aims for that end, give or take what counts as a change. */
function aim({ direction, minKg, maxKg }: Goal): Goal {
  if (direction === "lose") return { direction, minKg, maxKg: maxKg ?? (minKg && minKg * (1 + WEIGHT_CHANGE_SHARE)) };
  if (direction === "gain") return { direction, minKg: minKg ?? (maxKg && maxKg * (1 - WEIGHT_CHANGE_SHARE)), maxKg };
  return { direction, minKg, maxKg };
}

export function weightVerdict(weighins: WeighDay[], goalSet: Goal, today: Day): WeightVerdict {
  const goal = aim(goalSet);
  const t = weightTrend(weighins, today);
  // An old weigh-in does not say where the weight is now.
  const position = t.currentKg === null || !t.count ? null : positionIn(t.currentKg, goal);
  const { direction } = goal;

  let vet: WeightVerdict["vet"] = null;
  if (t.perWeekShare !== null && -t.perWeekShare > FAST_LOSS_PER_WEEK) vet = "fastLoss";
  else if (direction !== "lose" || position === "below") {
    const month = weighins.filter((w) => w.day <= today && w.day >= addDays(today, -SUMMARY_DAYS));
    if (month.length >= 2 && (month[0].kg - month.at(-1)!.kg) / month[0].kg > UNINTENDED_LOSS) vet = "unintendedLoss";
  }

  let state: WeightState;
  if (!t.latest) state = "none";
  else if (direction === "lose" || direction === "gain") {
    const other = direction === "lose" ? "below" : "above";
    if (position === "in") state = "inRange";
    else if (position === other) state = "past";
    else if (t.trend === "unknown") state = "fewData";
    else if (t.trend === "flat") state = "flat";
    else state = (t.trend === "falling") === (direction === "lose") ? "onTrack" : "wrongWay";
  } else if (direction === "maintain") {
    if (t.trend === "unknown") state = "fewData";
    else if (position === "in" || position === null) state = t.trend === "flat" ? "steady" : "drifting";
    else if (t.trend === "flat") state = "flat";
    else state = (t.trend === "falling") === (position === "above") ? "onTrack" : "wrongWay";
  } else state = t.trend === "unknown" ? "fewData" : "noGoal";

  // Distance to the nearest edge of the range, and the time it takes if the trend leads there.
  const edge = position === "above" ? (goalSet.maxKg ?? goalSet.minKg!) : position === "below" ? (goalSet.minKg ?? goalSet.maxKg!) : null;
  const toGoKg = edge === null || t.currentKg === null ? null : Math.abs(edge - t.currentKg);
  let etaDays: number | null = null;
  if (state === "onTrack" && toGoKg !== null && t.perWeekKg) etaDays = Math.ceil((toGoKg / Math.abs(t.perWeekKg)) * 7 - 1e-6);
  const overAYear = etaDays !== null && etaDays > MAX_ETA_DAYS;
  let etaDay: Day | null = null;
  if (etaDays !== null && !overAYear) {
    const day = addDays(t.latest!.day, etaDays);
    etaDay = day < today ? today : day;
  }

  const ok = vet
    ? false
    : state === "none" || state === "fewData"
      ? null
      : state === "onTrack" || state === "inRange" || state === "steady" || state === "noGoal";

  return {
    ...t,
    state,
    position,
    toGoKg,
    etaDays,
    etaDay,
    overAYear,
    suggestMaintain: (direction === "lose" || direction === "gain") && (state === "inRange" || state === "past"),
    vet,
    ok,
  };
}
