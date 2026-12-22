import { useMemo } from "react";
import { useQueries, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useApp } from "./app";
import { useNow } from "./useNow";
import { tz } from "./format";
import { addDays, addMonths, dayOf, monthOfDay, type Day } from "./analysis/dates";
import { buildDays } from "./analysis/days";
import { indexFoods } from "./analysis/foods";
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

export type Range = { days: number } | { all: true } | { from: Day };

/**
 * The dog's log from the start of the range, combined from one cached query per month, plus
 * everything the long-term views derive from it. null until all of it has arrived, so no
 * view ever judges part of the data.
 */
export function useDogData(range: Range) {
  const { dog } = useApp();
  const { timeZone, today } = useHouseholdDay();
  const trials = useTrials();
  const trial = trials?.find((t) => t.status === "active");
  const all = "all" in range;
  const first = useQuery(api.analysis.firstEntry, all ? { dogId: dog._id } : "skip");

  let from: Day | null = null;
  if ("from" in range) from = range.from;
  else if ("days" in range) from = addDays(today, -(range.days - 1));
  else if (first !== undefined) from = first === null ? today : dayOf(first, timeZone);
  // A running trial's baseline is always needed.
  if (from && trial && addDays(trial.start, -BASELINE_DAYS) < from) from = addDays(trial.start, -BASELINE_DAYS);
  const loadFrom = trials ? from : null;

  const queries = useMemo(() => {
    const out: Parameters<typeof useQueries>[0] = {};
    if (!loadFrom) return out;
    // A switch is only recognised against what was eaten before it, so start a bit earlier.
    // Months are UTC: the extra day covers households east of Greenwich, and the current UTC
    // month can already be the next one.
    const last = monthOfDay(addDays(today, 1));
    for (let m = monthOfDay(addDays(loadFrom, -SWITCH_LOOKBACK_DAYS - 1)); m <= last; m = addMonths(m, 1)) out[m] = { query: api.analysis.month, args: { dogId: dog._id, month: m } };
    return out;
  }, [dog._id, loadFrom, today]);
  const months = useQueries(queries);

  const overview = useQuery(api.analysis.overview, { dogId: dog._id });
  const foods = useAllFoods();
  const marks = useQuery(api.dayMarks.list, loadFrom ? { dogId: dog._id, from: loadFrom, to: addDays(today, 1) } : "skip");
  const changes = useQuery(api.foodChanges.list, { dogId: dog._id });

  const log = useMemo(() => {
    const keys = Object.keys(queries).sort();
    const entries: Entry[] = [];
    const behaviourLogs: BehaviourEntry[] = [];
    for (const k of keys) {
      const month = months[k] as unknown;
      if (month instanceof Error) throw month;
      if (month === undefined) return null;
      const m = month as { events: Entry[]; behaviourLogs: BehaviourEntry[] };
      entries.push(...m.events);
      behaviourLogs.push(...m.behaviourLogs);
    }
    return keys.length ? { entries, behaviourLogs } : null;
  }, [months, queries]);

  return useMemo(() => {
    if (!log || !loadFrom || !overview || !foods || !marks || !changes || !trials) return null;
    const days = buildDays({
      entries: log.entries,
      behaviours: log.behaviourLogs,
      foods,
      marks: marks.map((day) => ({ day })),
      timeZone,
      today,
    });
    // Days before the range are only there to fill the months.
    for (const d of days.keys()) if (d < loadFrom) days.delete(d);
    const foodIndex = indexFoods(foods);
    const entries = log.entries.filter((e) => dayOf(e.at, timeZone) >= loadFrom && dayOf(e.at, timeZone) <= today);
    const periods = medicationPeriods(overview.medications, entries, timeZone, today);
    const markers = changes.filter((c) => c.kind === "marker").map((c) => ({ id: c._id as string, day: c.day, foodId: c.foodId as string | undefined, foodName: c.foodName ?? "", previous: c.previous, note: c.note }));
    const dismissals = changes.filter((c) => c.kind === "dismissed").map((c) => ({ id: c._id as string, day: c.day, key: c.key ?? "" }));
    const known = knownSwitches(log.entries, foodIndex, timeZone, today, markers, dismissals);
    const switches = known.filter((s) => s.day >= loadFrom);
    return {
      from: loadFrom,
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
  }, [log, loadFrom, overview, foods, marks, changes, trials, trial, timeZone, today]);
}

export type DogData = NonNullable<ReturnType<typeof useDogData>>;
