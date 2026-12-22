import { dayOf, diffDays, type Day } from "./dates";
import { foodKey, isMainItem, resolveItem, type FoodIndex } from "./foods";
import {
  MARKER_REPLACES_DAYS,
  SWITCH_ABSENT_DAYS,
  SWITCH_GAP_DAYS,
  SWITCH_MIN_DAYS,
  SWITCH_MIN_HISTORY,
  SWITCH_MIN_SHARE,
  SWITCH_WINDOW,
} from "./thresholds";
import type { Entry } from "./types";

/** The main foods eaten on each day that has any, oldest first. */
export function mainFoodDays(entries: Entry[], foods: FoodIndex, timeZone: string, today: Day) {
  const days = new Map<Day, Map<string, string>>();
  for (const e of entries) {
    if (e.type !== "meal" || e.appetite === "none") continue;
    const day = dayOf(e.at, timeZone);
    if (day > today) continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, foods);
      if (!isMainItem(e, food)) continue;
      let set = days.get(day);
      if (!set) days.set(day, (set = new Map()));
      set.set(foodKey(item, food), food?.name ?? item.name);
    }
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, set]) => ({ day, foods: set }));
}

export type FoodSwitch = {
  day: Day;
  to: { key: string; name: string }[];
  /** Foods that stopped; empty when the new one was added to what there was. */
  from: { key: string; name: string }[];
  /** Hidden by a gap in logging. */
  approximate: boolean;
};

/**
 * A switch is a main food that was not eaten lately and then stays. A single substitute
 * day or a rotation of known foods is none; a gradual transition is one.
 */
export function detectSwitches(logged: { day: Day; foods: Map<string, string> }[]): FoodSwitch[] {
  const found: (FoodSwitch & { index: number })[] = [];
  for (let i = SWITCH_MIN_HISTORY; i < logged.length; i++) {
    const before = logged.slice(Math.max(0, i - SWITCH_ABSENT_DAYS), i);
    for (const [key, name] of logged[i].foods) {
      if (before.some((d) => d.foods.has(key))) continue;
      const after = logged.slice(i, i + SWITCH_WINDOW);
      const count = after.filter((d) => d.foods.has(key)).length;
      if (count < SWITCH_MIN_DAYS || count / after.length < SWITCH_MIN_SHARE) continue;
      const last = found.at(-1);
      const approximate = diffDays(logged[i - 1].day, logged[i].day) > SWITCH_GAP_DAYS;
      // New foods arriving within one transition are one switch.
      if (last && i - last.index < SWITCH_WINDOW) last.to.push({ key, name });
      else found.push({ index: i, day: logged[i].day, to: [{ key, name }], from: [], approximate });
    }
  }
  return found.map(({ index, ...s }) => {
    const before = logged.slice(Math.max(0, index - SWITCH_ABSENT_DAYS), index);
    // Skip the transition itself when looking for what stopped.
    const later = logged.slice(index + SWITCH_WINDOW);
    const settled = (later.length >= SWITCH_MIN_DAYS ? later : logged.slice(-SWITCH_MIN_DAYS)).slice(0, SWITCH_WINDOW);
    const stopped = new Map<string, string>();
    for (const d of before) {
      for (const [key, name] of d.foods) {
        const usual = before.filter((x) => x.foods.has(key)).length / before.length >= SWITCH_MIN_SHARE;
        if (usual && !settled.some((x) => x.foods.has(key))) stopped.set(key, name);
      }
    }
    return { ...s, from: [...stopped].map(([key, name]) => ({ key, name })) };
  });
}

export type Marker = { id: string; day: Day; foodId?: string; foodName: string; previous?: string; note?: string };
export type Dismissal = { id: string; day: Day; key: string };

export type SwitchView =
  | ({ source: "manual"; approximate: false } & Marker)
  | { source: "detected"; day: Day; foodName: string; previous?: string; approximate: boolean; key: string; dismissedId?: string };

/**
 * Manual markers and detected switches together, newest first. A marker within a week of a
 * detected switch replaces it; dismissed detections carry the id that restores them.
 */
export function mergeSwitches(detected: FoodSwitch[], markers: Marker[], dismissals: Dismissal[]): SwitchView[] {
  const out: SwitchView[] = markers.map((m) => ({ ...m, source: "manual", approximate: false }));
  for (const s of detected) {
    if (markers.some((m) => Math.abs(diffDays(m.day, s.day)) <= MARKER_REPLACES_DAYS)) continue;
    const key = s.to.map((f) => f.key).sort().join("|");
    out.push({
      source: "detected",
      day: s.day,
      foodName: s.to.map((f) => f.name).join(" + "),
      previous: s.from.map((f) => f.name).join(" + ") || undefined,
      approximate: s.approximate,
      key,
      dismissedId: dismissals.find((d) => d.key === key && Math.abs(diffDays(d.day, s.day)) <= MARKER_REPLACES_DAYS)?.id,
    });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}

/**
 * The switches to show in a view that starts on `from`. `entries` must reach back before
 * that day: a switch is only recognised against what was eaten before it.
 */
export function switchesSince(entries: Entry[], foods: FoodIndex, timeZone: string, today: Day, from: Day, markers: Marker[], dismissals: Dismissal[]): SwitchView[] {
  const detected = detectSwitches(mainFoodDays(entries, foods, timeZone, today));
  return mergeSwitches(detected, markers, dismissals).filter((s) => s.day >= from);
}
