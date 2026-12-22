import { addDays, dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { mean } from "./metrics";
import { DEFAULT_TREAT_LIMIT_PCT, MIN_DAYS_AVERAGE, MIN_MARKED_DAYS, ON_GOAL, SUMMARY_DAYS } from "./thresholds";
import type { Trend } from "./weight";

export type FeedingDay = { day: Day; kcal: number; treatKcal: number; marked: boolean; uneaten: boolean };

/**
 * A day's calories as far as they can be used: a marked day (no meals = 0 kcal) or a day
 * with logged meals, as long as nothing has unknown calories. Today only counts once marked.
 */
export function feedingDay(days: Days, day: Day, today: Day): FeedingDay | "unknown" | null {
  const d = days.get(day);
  if (day > today || !d || (day === today && !d.marked)) return null;
  if (!d.marked && !d.food) return null;
  if (d.food?.unknownKcal) return "unknown";
  return { day, kcal: d.food?.kcal ?? 0, treatKcal: d.food?.treatKcal ?? 0, marked: d.marked, uneaten: !!d.food?.uneaten };
}

export type Intake = {
  /** "marked": only fully logged days. "estimate": may be missing meals. */
  mode: "marked" | "estimate";
  days: FeedingDay[];
  /** Days left out because something had unknown calories. */
  excludedUnknown: number;
  uneatenDays: number;
  /** null when fewer than the needed days. */
  avg: number | null;
  treatShare: number | null;
};

/** Intake over [from, to]. */
export function intakeBetween(days: Days, from: Day, to: Day, today: Day, minDays = MIN_DAYS_AVERAGE, minMarked = MIN_MARKED_DAYS): Intake {
  const usable: FeedingDay[] = [];
  let excludedUnknown = 0;
  for (const day of dayRange(from, to)) {
    const f = feedingDay(days, day, today);
    if (f === "unknown") excludedUnknown++;
    else if (f) usable.push(f);
  }
  const marked = usable.filter((d) => d.marked);
  const mode = marked.length >= minMarked ? "marked" : "estimate";
  const used = mode === "marked" ? marked : usable;
  const enough = used.length >= minDays;
  const total = used.reduce((s, d) => s + d.kcal, 0);
  return {
    mode,
    days: used,
    excludedUnknown,
    uneatenDays: used.filter((d) => d.uneaten).length,
    avg: enough ? mean(used.map((d) => d.kcal)) : null,
    treatShare: enough && total > 0 ? used.reduce((s, d) => s + d.treatKcal, 0) / total : null,
  };
}

/** The last 28 days: up to today once it is marked, otherwise up to yesterday. */
export function feedingWindow(days: Days, today: Day): { from: Day; to: Day } {
  const to = days.get(today)?.marked ? today : addDays(today, -1);
  return { from: addDays(to, -(SUMMARY_DAYS - 1)), to };
}

export type IntakeVsGoal = "under" | "on" | "over" | null;

export function intakeVsGoal(avg: number | null, goal: number | undefined): IntakeVsGoal {
  if (avg === null || !goal) return null;
  if (avg > goal * (1 + ON_GOAL)) return "over";
  if (avg < goal * (1 - ON_GOAL)) return "under";
  return "on";
}

export type FeedingAnswer =
  | "right"
  | "moreOrMissing"
  | "moreThanNeeded"
  | "notLosing"
  | "notEnough"
  | "fallingMayMissMeals"
  | "notGaining"
  | "notGainingMayMissMeals"
  | "paper"
  | "weightOnly"
  | "noData";

export type FeedingVerdict = {
  answer: FeedingAnswer;
  ok: boolean | null;
  vsGoal: IntakeVsGoal;
  /** Intake differs from the calorie goal although the weight does what it should. */
  goalIsEstimate?: boolean;
  /** Weight falls although more than the goal is eaten and a gain or steady weight is wanted. */
  vet?: boolean;
};

/** The weight trend outweighs the calorie goal, which is only an estimate. */
export function feedingVerdict(input: {
  direction: "lose" | "gain" | "maintain" | undefined;
  trend: Trend;
  intake: Pick<Intake, "avg" | "mode">;
  goal: number | undefined;
}): FeedingVerdict {
  const { direction, trend, intake, goal } = input;
  const estimate = intake.mode === "estimate";
  let vsGoal = intakeVsGoal(intake.avg, goal);
  // With meals possibly missing, "over" is safe to say and "under" or "on" are not.
  if (estimate && vsGoal !== "over") vsGoal = null;
  if (intake.avg === null) return { answer: direction && trend !== "unknown" ? "weightOnly" : "noData", ok: null, vsGoal };
  if (!direction) return { answer: "weightOnly", ok: null, vsGoal };
  if (trend === "unknown") return { answer: "paper", ok: null, vsGoal };
  const wanted = direction === "lose" ? "falling" : direction === "gain" ? "rising" : "flat";
  if (trend === wanted) return { answer: "right", ok: true, vsGoal, goalIsEstimate: vsGoal === "under" || vsGoal === "over" };
  if (trend === "rising") return { answer: vsGoal === "over" ? "moreThanNeeded" : "moreOrMissing", ok: false, vsGoal };
  if (trend === "flat") {
    if (direction === "lose") return { answer: "notLosing", ok: false, vsGoal };
    return { answer: estimate ? "notGainingMayMissMeals" : "notGaining", ok: false, vsGoal };
  }
  // Falling although a gain or a steady weight is wanted.
  return { answer: estimate ? "fallingMayMissMeals" : "notEnough", ok: false, vsGoal, vet: vsGoal === "over" };
}

export const treatLimit = (pct: number | undefined) => (pct ?? DEFAULT_TREAT_LIMIT_PCT) / 100;
