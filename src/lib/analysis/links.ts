import { addDays, dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { factorContext, factorsOf } from "./factors";
import { treatLimit } from "./feeding";
import type { FoodIndex } from "./foods";
import { isWorse, judge, measure, WINDOWS, type Factor, type Outcome, type PatternRow } from "./patterns";
import { trialShare, trialSlips, trialStep, type Trial, type TrialStep } from "./trial";
import type { Entry } from "./types";

/** How far back connections are looked for. */
export const LINK_DAYS = 182;

/** Something that goes with better or worse days. */
export type Connection = PatternRow & {
  /** More than one when they were always given together and so can't be told apart. */
  factors: Factor[];
  worse: boolean;
};

const outcomeKey = (o: Outcome) => (o.kind === "stool" ? "stool" : o.id);

/**
 * Ingredients and medication against every behaviour and stool, judged as one family and
 * strongest first. `compared` names the behaviours (and "stool") with enough data to judge anything.
 */
export function connections(input: { days: Days; medicationDays: Map<string, Set<Day>>; today: Day; behaviours: string[]; treatLimitPct?: number }): { links: Connection[]; compared: string[] } {
  const { days, medicationDays, today } = input;
  const from = addDays(today, -(LINK_DAYS - 1));
  const ctx = factorContext(days, medicationDays, treatLimit(input.treatLimitPct));
  const factors = factorsOf(days, medicationDays, today, from).filter((f) => f.kind === "ingredient" || f.kind === "medication");
  const calendar = dayRange(from, today);
  const outcomes: Outcome[] = [...input.behaviours.map((id): Outcome => ({ kind: "behaviour", id })), { kind: "stool" }];
  const { rows } = judge(outcomes.flatMap((o) => factors.map((f) => measure(f, o, o.kind === "stool" ? WINDOWS.stool : WINDOWS.twoWeeks, ctx, calendar))));
  const groups = new Map<string, Connection>();
  for (const r of rows) {
    if (r.verdict === "tooFew" || r.verdict === "nothing" || !r.meaningful) continue;
    const key = [outcomeKey(r.outcome), r.factor.kind, r.with.n, r.without.n, r.with.avg?.toFixed(3)].join();
    const same = groups.get(key);
    if (same) same.factors.push(r.factor);
    else groups.set(key, { ...r, factors: [r.factor], worse: isWorse(r) });
  }
  return { links: [...groups.values()], compared: [...new Set(rows.filter((r) => r.verdict !== "tooFew" && r.verdict !== "fewPeriods").map((r) => outcomeKey(r.outcome)))] };
}

/** The ingredient most likely behind worse days, if there is any. */
export const suspectOf = (links: Connection[]) => links.find((l) => l.worse && l.factor.kind === "ingredient") ?? null;

/** Per behaviour and for stool, the one with the clearest connection first. */
export function byOutcome(links: Connection[]): { key: string; links: Connection[] }[] {
  const groups = new Map<string, Connection[]>();
  for (const l of links) {
    const key = outcomeKey(l.outcome);
    const group = groups.get(key);
    if (group) group.push(l);
    else groups.set(key, [l]);
  }
  return [...groups].map(([key, links]) => ({ key, links }));
}

/** `id` is a behaviour's, or "stool", as in the topic's address. */
export const linksFor = (links: Connection[], id: string) => links.filter((l) => outcomeKey(l.outcome) === id);

/** How far a running trial is, and how often something slipped in. */
export function trialProgress(trial: Trial, entries: Entry[], foods: FoodIndex, timeZone: string, today: Day): { share: number; step: TrialStep; slips: number } {
  const { slips } = trialSlips(trial, entries, foods, timeZone, today);
  return {
    share: trialShare(trial, today),
    step: trialStep(trial, today),
    slips: slips.filter((s) => s.source === "manual" || !s.ignored).length,
  };
}
