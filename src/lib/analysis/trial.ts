import { addDays, dayOf, diffDays, type Day } from "./dates";
import type { Span } from "./compare";
import { foodKey, resolveItem, type FoodIndex } from "./foods";
import { BASELINE_DAYS, PHASE_DAYS } from "./thresholds";
import type { Entry, FoodInfo, Item } from "./types";

export type Reintro = { id: string; ingredients: string[]; start: Day; weeks: number };

export type Trial = {
  mode: "only" | "avoid";
  ingredients: string[];
  start: Day;
  weeks: number;
  status: "active" | "finished" | "stopped";
  endedOn?: Day;
  reintros: Reintro[];
  manualSlips: { id: string; day: Day; text: string }[];
  ignoredSlips: string[];
};

/** The last day the trial covers. */
export const trialEnd = (t: Trial, today: Day): Day => (t.status !== "active" && t.endedOn ? t.endedOn : today);
export const coversDay = (t: Trial, day: Day, today: Day) => day >= t.start && day <= trialEnd(t, today);

/** The reintroduction running on a day, if any. */
export function reintroOn(t: Trial, day: Day): Reintro | undefined {
  return [...t.reintros].sort((a, b) => a.start.localeCompare(b.start)).filter((r) => r.start <= day).at(-1);
}

export type TrialStep =
  | { step: "trial"; week: number; weeks: number }
  | { step: "reintro"; reintro: Reintro; week: number };

export function trialStep(t: Trial, today: Day): TrialStep {
  const day = trialEnd(t, today);
  const reintro = reintroOn(t, day);
  if (reintro) return { step: "reintro", reintro, week: Math.floor(diffDays(reintro.start, day) / 7) + 1 };
  return { step: "trial", week: Math.floor(Math.max(0, diffDays(t.start, day)) / 7) + 1, weeks: t.weeks };
}

/** How much of the planned weeks is over; all of it once something is given again. */
export const trialShare = (t: Trial, today: Day) => (trialStep(t, today).step === "reintro" ? 1 : Math.max(0, Math.min(1, (diffDays(t.start, today) + 1) / (t.weeks * 7))));

export type FoodCheck = {
  /** Items with an ingredient the trial does not allow. */
  breaks: { name: string; ingredients: string[] }[];
  /** Items whose ingredients are unknown. */
  unknown: string[];
};

/** What the items of a meal on `day` mean for the trial. */
export function checkItems(t: Trial, items: Item[], foods: FoodIndex, day: Day): FoodCheck {
  const reintroduced = new Set(reintroOn(t, day)?.ingredients ?? []);
  const listed = new Set(t.ingredients);
  const out: FoodCheck = { breaks: [], unknown: [] };
  for (const item of items) {
    const food = resolveItem(item, foods);
    const name = food?.name ?? item.name;
    if (food?.ingredients === undefined) {
      out.unknown.push(name);
      continue;
    }
    const bad = food.ingredients.filter((i) => !reintroduced.has(i) && (t.mode === "only" ? !listed.has(i) : listed.has(i)));
    if (bad.length) out.breaks.push({ name, ingredients: bad });
  }
  return out;
}

export type Slip =
  | { source: "meal"; id: string; day: Day; foods: string[]; ingredients: string[]; ignored: boolean }
  | { source: "manual"; id: string; day: Day; text: string };

/**
 * Slips derived from the meals logged during the trial, plus the ones added by hand.
 * Meals with unknown ingredients are listed apart: neither clean nor a slip.
 */
export function trialSlips(t: Trial, entries: Entry[], foods: FoodIndex, timeZone: string, today: Day) {
  const slips: Slip[] = t.manualSlips.map((s) => ({ source: "manual", ...s }));
  const unchecked: { id: string; day: Day; foods: string[] }[] = [];
  const ignored = new Set(t.ignoredSlips);
  for (const e of entries) {
    if (e.type !== "meal" || e.appetite === "none") continue;
    const day = dayOf(e.at, timeZone);
    if (!coversDay(t, day, today)) continue;
    const check = e.items?.length ? checkItems(t, e.items, foods, day) : { breaks: [], unknown: [e.mealName ?? ""] };
    if (check.breaks.length) {
      slips.push({
        source: "meal",
        id: e.id,
        day,
        foods: check.breaks.map((b) => b.name),
        ingredients: [...new Set(check.breaks.flatMap((b) => b.ingredients))],
        ignored: ignored.has(e.id),
      });
    } else if (check.unknown.length) unchecked.push({ id: e.id, day, foods: check.unknown });
  }
  slips.sort((a, b) => b.day.localeCompare(a.day));
  unchecked.sort((a, b) => b.day.localeCompare(a.day));
  return { slips, unchecked };
}

export const baselineSpan = (t: Trial): Span => ({ from: addDays(t.start, -BASELINE_DAYS), to: addDays(t.start, -1) });

/** The trial itself: from the start to the first reintroduction or the end. */
export function trialPhase(t: Trial, today: Day): Span {
  const first = t.reintros.map((r) => r.start).sort()[0];
  const end = trialEnd(t, today);
  return { from: t.start, to: first && first <= end ? addDays(first, -1) : end };
}

/** The last weeks of the trial phase, at most four (the baseline's length). */
export function latestSpan(t: Trial, today: Day, days = BASELINE_DAYS): Span {
  const phase = trialPhase(t, today);
  const from = addDays(phase.to, -(days - 1));
  return { from: from < phase.from ? phase.from : from, to: phase.to };
}

/** Without a baseline: the first two weeks against the latest two, once they do not overlap. */
export function substituteSpans(t: Trial, today: Day): { before: Span; after: Span } | null {
  const phase = trialPhase(t, today);
  if (diffDays(phase.from, phase.to) + 1 < 2 * PHASE_DAYS) return null;
  return {
    before: { from: phase.from, to: addDays(phase.from, PHASE_DAYS - 1) },
    after: { from: addDays(phase.to, -(PHASE_DAYS - 1)), to: phase.to },
  };
}

/** A reintroduction against the end of the trial phase. */
export function reintroSpans(t: Trial, r: Reintro, today: Day): { before: Span; after: Span } {
  const next = t.reintros.map((x) => x.start).filter((s) => s > r.start).sort()[0];
  const planned = addDays(r.start, r.weeks * 7 - 1);
  let to = trialEnd(t, today);
  if (next && addDays(next, -1) < to) to = addDays(next, -1);
  else if (!next && planned < to && t.status !== "active") to = planned;
  return { before: latestSpan(t, today, PHASE_DAYS), after: { from: r.start, to } };
}

/** Foods eaten since the start that the trial does not allow or cannot judge (`bad` is null). */
export function wouldBreak(t: Trial, entries: Entry[], foods: FoodIndex, timeZone: string, today: Day) {
  const rows = new Map<string, { key: string; name: string; food?: FoodInfo; bad: string[] | null }>();
  for (const e of entries) {
    if (e.type !== "meal" || e.appetite === "none") continue;
    const day = dayOf(e.at, timeZone);
    if (!coversDay(t, day, today)) continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, foods);
      const check = checkItems(t, [item], foods, day);
      const bad = check.unknown.length ? null : (check.breaks[0]?.ingredients ?? []);
      if (bad?.length === 0) continue;
      const key = foodKey(item, food);
      const before = rows.get(key)?.bad ?? [];
      rows.set(key, { key, name: food?.name ?? item.name.trim(), food, bad: bad && [...new Set([...before, ...bad])] });
    }
  }
  return [...rows.values()];
}
