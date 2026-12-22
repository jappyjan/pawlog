import { useMemo } from "react";
import { useQueries, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { useApp } from "./app";
import { useNow } from "./useNow";
import { tz } from "./format";
import { addDays, dayOf, type Day } from "./analysis/dates";
import { buildDays } from "./analysis/days";
import { indexFoods } from "./analysis/foods";
import { covers, loadPlan } from "./analysis/loadPlan";
import { medicationDays, medicationPeriods } from "./analysis/meds";
import { knownSwitches } from "./analysis/switches";
import { changeEvents } from "./analysis/changes";
import { BASELINE_DAYS, SWITCH_LOOKBACK_DAYS } from "./analysis/thresholds";
import type { BehaviourEntry, Entry, FoodInfo } from "./analysis/types";

/** The household's calendar: its timezone, or this device's until one is set, and today in it. */
export function useHouseholdDay() {
  const { household } = useApp();
  const now = useNow(60_000);
  const timeZone = household.timezone ?? tz();
  return { timeZone, today: dayOf(now, timeZone) };
}

/** Foods including deleted ones, as the analysis needs them. */
export function useAllFoods(skip = false) {
  const rows = useQuery(api.foods.all, skip ? "skip" : {});
  return useMemo(
    () => rows?.map((f): FoodInfo & { brand?: string } => ({ ...f, id: f._id })),
    [rows],
  );
}

export function useTrials() {
  const { dog } = useApp();
  const rows = useQuery(api.trials.list, { dogId: dog._id });
  return useMemo(() => rows?.map((t) => ({ ...t, id: t._id })), [rows]);
}

export type Range = { days: number } | { all: true } | { from: Day; to?: Day };
type Month = FunctionReturnType<typeof api.analysis.month>;

/**
 * The dog's log over the range, combined from one cached query per month, plus everything the
 * long-term views derive from it. null until all of it has arrived, so no view ever judges
 * part of the data. `baseline` adds the weeks before a running trial, however long ago.
 */
export function useDogData(range: Range, { baseline = false } = {}) {
  const { dog } = useApp();
  const { timeZone, today } = useHouseholdDay();
  const trials = useTrials();
  const trial = trials?.find((t) => t.status === "active");
  const all = "all" in range;
  const first = useQuery(api.analysis.firstEntry, all ? { dogId: dog._id } : "skip");

  let from: Day | null = null;
  if ("from" in range) from = range.from;
  else if ("days" in range) from = addDays(today, -(range.days - 1));
  else if (first !== undefined) {
    from = first === null ? today : dayOf(first, timeZone);
    // Everything logged so far may be dated in the future.
    if (from > today) from = today;
  }
  const to = "from" in range && range.to && range.to < today ? range.to : today;
  const trialStart = baseline ? trial?.start : undefined;
  const ready = !!trials;

  const plan = useMemo(() => {
    if (!from || !ready) return null;
    return loadPlan({ from, to }, trialStart ? { from: addDays(trialStart, -BASELINE_DAYS), to: addDays(trialStart, -1) } : undefined);
  }, [from, to, trialStart, ready]);
  const queries = useMemo(
    () => Object.fromEntries((plan?.months ?? []).map((month) => [month, { query: api.analysis.month, args: { dogId: dog._id, month } }])),
    [dog._id, plan],
  );
  const months: Record<string, Month | Error | undefined> = useQueries(queries);

  const overview = useQuery(api.analysis.overview, { dogId: dog._id });
  const foods = useAllFoods();
  const marks = useQuery(api.dayMarks.list, plan ? { dogId: dog._id, from: plan.extra?.from ?? plan.from, to: addDays(plan.to, 1) } : "skip");
  const changes = useQuery(api.foodChanges.list, { dogId: dog._id });

  const log = useMemo(() => {
    const keys = Object.keys(queries).sort();
    const entries: Entry[] = [];
    const behaviourLogs: BehaviourEntry[] = [];
    for (const k of keys) {
      const month = months[k];
      if (month instanceof Error) throw month;
      if (month === undefined) return null;
      entries.push(...month.events);
      behaviourLogs.push(...month.behaviourLogs);
    }
    return keys.length ? { entries, behaviourLogs } : null;
  }, [months, queries]);

  return useMemo(() => {
    if (!log || !plan || !overview || !foods || !marks || !changes || !trials) return null;
    const days = buildDays({
      entries: log.entries,
      behaviours: log.behaviourLogs,
      foods,
      marks: marks.map((day) => ({ day })),
      timeZone,
      today,
    });
    // Days outside the range are only there to fill the months.
    for (const d of days.keys()) if (!covers(plan, d)) days.delete(d);
    const foodIndex = indexFoods(foods);
    const entries = log.entries.filter((e) => covers(plan, dayOf(e.at, timeZone)));
    const periods = medicationPeriods(overview.medications, entries, timeZone, today);
    const markers = changes.filter((c) => c.kind === "marker").map((c) => ({ id: c._id as string, day: c.day, foodId: c.foodId as string | undefined, foodName: c.foodName ?? "", previous: c.previous, note: c.note }));
    const dismissals = changes.filter((c) => c.kind === "dismissed").map((c) => ({ id: c._id as string, day: c.day, key: c.key ?? "" }));
    // Not from the baseline's weeks: with a stretch missing in between, old food would look new.
    const lookback = addDays(plan.from, -SWITCH_LOOKBACK_DAYS);
    const continuous = plan.extra ? log.entries.filter((e) => dayOf(e.at, timeZone) >= lookback) : log.entries;
    const known = knownSwitches(continuous, foodIndex, timeZone, today, markers, dismissals);
    const switches = known.filter((s) => s.day >= plan.from);
    return {
      /** The first day of the range; a trial's baseline can lie before it. */
      from: plan.from,
      today,
      timeZone,
      entries,
      days,
      foods,
      foodIndex,
      behaviours: overview.behaviours,
      medications: overview.medications,
      periods,
      medicationDays: medicationDays(periods, entries, timeZone, today),
      trials,
      trial,
      switches,
      /** Also the switches and markers from before the range. */
      knownSwitches: known,
      changes: changeEvents({ switches, periods, entries, trials, timeZone, today }),
    };
  }, [log, plan, overview, foods, marks, changes, trials, trial, timeZone, today]);
}

export type DogData = NonNullable<ReturnType<typeof useDogData>>;
