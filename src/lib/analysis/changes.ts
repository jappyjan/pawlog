import type { ChangeEvent } from "./beforeAfter";
import { dayOf, type Day } from "./dates";
import type { MedPeriod } from "./meds";
import type { SwitchView } from "./switches";
import type { Trial } from "./trial";
import type { Entry } from "./types";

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
    const id = s.source === "manual" ? s.id : `${s.day}:${s.key}`;
    out.push({ id: `food:${id}`, kind: "food", day: s.day, name: s.foodName, approximate: s.approximate });
  }
  const started = new Set<string>();
  for (const p of [...input.periods].sort((a, b) => a.from.localeCompare(b.from))) {
    if (!started.has(p.medicationId)) {
      out.push({ id: `med:${p.medicationId}`, kind: "medStart", day: p.from, name: p.name, approximate: p.approximate });
      started.add(p.medicationId);
    } else out.push({ id: `med:${p.medicationId}:${p.from}`, kind: "medStart", day: p.from, name: p.name });
    if (!p.ongoing && p.to < input.today) out.push({ id: `medEnd:${p.medicationId}:${p.to}`, kind: "medEnd", day: p.to, name: p.name });
  }
  for (const e of input.entries) {
    const day = dayOf(e.at, input.timeZone);
    if (e.type === "vet" && day <= input.today) out.push({ id: `vet:${e.id}`, kind: "vet", day, name: e.notes ?? "" });
  }
  for (const t of input.trials) {
    const names = t.ingredients.join(", ");
    out.push({ id: `trial:${t.id}`, kind: "trialStart", day: t.start, name: names });
    for (const r of t.reintros) out.push({ id: `reintro:${r.id}`, kind: "reintro", day: r.start, name: r.ingredients.join(", ") });
    if (t.endedOn) out.push({ id: `trialEnd:${t.id}`, kind: "trialEnd", day: t.endedOn, name: names });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
