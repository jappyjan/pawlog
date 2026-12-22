import type { ChangeEvent } from "./beforeAfter";
import { dayOf, type Day } from "./dates";
import { nameKey, type FoodIndex } from "./foods";
import type { MedPeriod } from "./meds";
import type { SwitchView } from "./switches";
import type { Trial } from "./trial";
import type { Entry } from "./types";

export const switchId = (s: SwitchView) => `food:${s.source === "manual" ? s.id : `${s.day}:${s.key}`}`;

/** The latest change that brought in a medication, food or ingredient (else took it away), to look at before and after it. */
export function changeFor(factor: { kind: string; id: string }, changes: ChangeEvent[], switches: SwitchView[], foods: FoodIndex): string | undefined {
  if (factor.kind === "medication") return changes.filter((c) => c.kind === "medStart" && c.id.split(":")[1] === factor.id).at(-1)?.id;
  if (factor.kind !== "food" && factor.kind !== "ingredient") return undefined;
  const has = (key: string) => (factor.kind === "food" ? key === factor.id : !!foods.byId.get(key)?.ingredients?.includes(factor.id));
  const keys = (s: SwitchView) => (s.source === "detected" ? s.key.split("|") : [s.foodId ?? `name:${nameKey(s.foodName)}`]);
  const before = (s: SwitchView) => (s.previous ?? "").split(" + ").map((n) => foods.byName.get(nameKey(n))?.id ?? `name:${nameKey(n)}`);
  // Newest first, as the switches come.
  const kept = switches.filter((s) => s.source === "manual" || !s.dismissedId);
  const found = kept.find((s) => keys(s).some(has) && !before(s).some(has)) ?? kept.find((s) => !keys(s).some(has) && before(s).some(has));
  return found && switchId(found);
}

/** Everything that changed something: food, medication, vet visits and trials. Oldest first. */
export function changeEvents(input: {
  switches: SwitchView[];
  periods: MedPeriod[];
  entries: Entry[];
  trials: (Trial & { id: string })[];
  timeZone: string;
  today: Day;
}): ChangeEvent[] {
  const out: ChangeEvent[] = [];
  for (const s of input.switches) {
    if (s.source === "detected" && s.dismissedId) continue;
    out.push({ id: switchId(s), kind: "food", day: s.day, name: s.foodName, approximate: s.approximate });
  }
  const started = new Set<string>();
  for (const p of [...input.periods].sort((a, b) => a.from.localeCompare(b.from))) {
    if (!started.has(p.medicationId)) {
      out.push({ id: `med:${p.medicationId}`, kind: "medStart", day: p.from, name: p.name, approximate: p.approximate });
      started.add(p.medicationId);
    } else out.push({ id: `med:${p.medicationId}:${p.from}`, kind: "medStart", day: p.from, name: p.name });
    if (!p.ongoing && p.to < input.today) out.push({ id: `medEnd:${p.medicationId}:${p.to}`, kind: "medEnd", day: p.to, name: p.name, approximate: p.approximateEnd });
  }
  for (const e of input.entries) {
    if (e.type !== "vet") continue;
    const day = dayOf(e.at, input.timeZone);
    if (day <= input.today) out.push({ id: `vet:${e.id}`, kind: "vet", day, name: e.notes ?? "" });
  }
  for (const t of input.trials) {
    out.push({ id: `trial:${t.id}`, kind: "trialStart", day: t.start, name: "", ingredients: t.ingredients });
    for (const r of t.reintros) out.push({ id: `reintro:${r.id}`, kind: "reintro", day: r.start, name: "", ingredients: r.ingredients });
    if (t.endedOn) out.push({ id: `trialEnd:${t.id}`, kind: "trialEnd", day: t.endedOn, name: "", ingredients: t.ingredients });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
