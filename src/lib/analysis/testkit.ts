/** Small builders for the analysis tests. Invented data only. */
import { addDays, startOfDayIn, type Day } from "./dates";
import { buildDays } from "./days";
import type { BehaviourEntry, Entry, FoodInfo, Item } from "./types";

export const TZ = "Europe/Berlin";
export const TODAY: Day = "2026-06-30";

let id = 0;
/** An instant at `hour` o'clock household time on a day. */
export const at = (day: Day, hour = 12, timeZone = TZ) => startOfDayIn(day, timeZone) + hour * 3_600_000;
export const ago = (n: number) => addDays(TODAY, -n);

export const entry = (type: Entry["type"], day: Day, extra: Partial<Entry> = {}): Entry => ({ id: `e${++id}`, type, at: at(day), ...extra });
export const meal = (day: Day, items: Item[], extra: Partial<Entry> = {}): Entry => {
  const kcals = items.map((i) => i.kcal).filter((k) => k !== undefined);
  return entry("meal", day, { items, kcal: kcals.length ? kcals.reduce((a, b) => a + b, 0) : undefined, ...extra });
};
export const weigh = (day: Day, weightKg: number) => entry("weight", day, { weightKg });
export const check = (day: Day, vitals: Entry["vitals"], hour = 12) => entry("vitals", day, { vitals, at: at(day, hour) });
export const note = (day: Day, severity: number, behaviourId = "lick"): BehaviourEntry => ({ behaviourId, at: at(day), severity });

export const food = (fid: string, extra: Partial<FoodInfo> = {}): FoodInfo => ({ id: fid, name: fid, kind: "dry", unit: "g", kcalPer: 350, ...extra });
export const item = (fid: string, kcal: number | undefined = 500): Item => ({ foodId: fid, name: fid, qty: 100, unit: "g", kcal });

export const build = (p: { entries?: Entry[]; behaviours?: BehaviourEntry[]; foods?: FoodInfo[]; marks?: Day[]; today?: Day; timeZone?: string }) =>
  buildDays({
    entries: p.entries ?? [],
    behaviours: p.behaviours ?? [],
    foods: p.foods ?? [],
    marks: (p.marks ?? []).map((day) => ({ day })),
    today: p.today ?? TODAY,
    timeZone: p.timeZone ?? TZ,
  });

/** Deterministic pseudo-random numbers in [0, 1). */
export function random(seed: number) {
  let s = (seed % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
