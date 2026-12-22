import type { Day } from "./dates";
import { compareBehaviour, compareStool, type Comparison, type StoolComparison } from "./compare";
import type { Days } from "./days";
import { MIN_DAYS_SIDE } from "./thresholds";
import { baselineSpan, latestSpan, substituteSpans, type Trial } from "./trial";

export type TrialMetric = { kind: "behaviour"; id: string } | { kind: "stool" };

export type TrialComparison = {
  /** Whether the 28 days before the start hold enough to compare with. */
  hasBaseline: boolean;
  /**
   * "baseline": before the trial against its latest weeks. "substitute": its first two weeks
   * against the latest two, a weaker comparison. null: not enough for either yet.
   */
  basis: "baseline" | "substitute" | null;
  result: Comparison | StoolComparison | null;
};

export function trialComparison(days: Days, trial: Trial, metric: TrialMetric, today: Day): TrialComparison {
  const compare = (a: { from: Day; to: Day }, b: { from: Day; to: Day }) =>
    metric.kind === "stool" ? compareStool(days, a, b) : compareBehaviour(days, metric.id, a, b);
  const withBaseline = compare(baselineSpan(trial), latestSpan(trial, today));
  const hasBaseline = withBaseline.before.n >= MIN_DAYS_SIDE;
  if (hasBaseline) return { hasBaseline, basis: "baseline", result: withBaseline };
  const spans = substituteSpans(trial, today);
  const substitute = spans && compare(spans.before, spans.after);
  return substitute?.change ? { hasBaseline, basis: "substitute", result: substitute } : { hasBaseline, basis: null, result: null };
}
