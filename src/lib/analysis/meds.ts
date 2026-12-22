import { addDays, dayOf, type Day } from "./dates";
import type { Entry } from "./types";

export type MedInfo = {
  id: string;
  name: string;
  dosage?: string;
  active: boolean;
  startedOn?: Day;
  endsOn?: Day;
  pauses?: { from: number; to?: number }[];
  createdAt: number;
  firstDoseAt?: number | null;
};

export type MedPeriod = {
  medicationId: string;
  /** Empty for a deleted medication. */
  name: string;
  deleted: boolean;
  from: Day;
  to: Day;
  /** The start is only the day the record was created. */
  approximate: boolean;
  ongoing: boolean;
};

/**
 * When each medication was given: from its start date (else first dose, else creation) to
 * its end, minus recorded pauses. Doses of deleted medications span their first to last dose.
 */
export function medicationPeriods(meds: MedInfo[], entries: Entry[], timeZone: string, today: Day): MedPeriod[] {
  const doses = new Map<string, { first: number; last: number }>();
  for (const e of entries) {
    if (e.type !== "medication" || !e.medicationId || dayOf(e.at, timeZone) > today) continue;
    const d = doses.get(e.medicationId);
    if (!d) doses.set(e.medicationId, { first: e.at, last: e.at });
    else {
      d.first = Math.min(d.first, e.at);
      d.last = Math.max(d.last, e.at);
    }
  }
  const out: MedPeriod[] = [];
  for (const m of meds) {
    const first = m.firstDoseAt ?? doses.get(m.id)?.first;
    const start = m.startedOn ?? dayOf(first ?? m.createdAt, timeZone);
    const approximate = !m.startedOn && first === undefined;
    const ended = !!m.endsOn && m.endsOn < today;
    const end = m.endsOn && m.endsOn < today ? m.endsOn : today;
    if (start > end) continue;
    // Cut recorded pauses out; the days a pause starts and ends still count as given.
    let from = start;
    const pauses = [...(m.pauses ?? [])].sort((a, b) => a.from - b.from);
    let open = true;
    for (const p of pauses) {
      const pausedOn = dayOf(p.from, timeZone);
      const resumed = p.to === undefined ? undefined : dayOf(p.to, timeZone);
      if (pausedOn < from) {
        if (resumed === undefined) open = false;
        else if (resumed > from) from = resumed;
        continue;
      }
      if (pausedOn >= end) break;
      if (resumed !== undefined && resumed <= addDays(pausedOn, 1)) continue;
      out.push({ medicationId: m.id, name: m.name, deleted: false, from, to: pausedOn, approximate, ongoing: false });
      if (resumed === undefined) {
        open = false;
        break;
      }
      from = resumed;
    }
    if (open && from <= end) {
      out.push({ medicationId: m.id, name: m.name, deleted: false, from, to: end, approximate, ongoing: !ended && m.active });
    }
  }
  const known = new Set(meds.map((m) => m.id));
  for (const [id, d] of doses) {
    if (known.has(id)) continue;
    out.push({ medicationId: id, name: "", deleted: true, from: dayOf(d.first, timeZone), to: dayOf(d.last, timeZone), approximate: false, ongoing: false });
  }
  return out;
}

/** Every day a medication was given or running, per medication. */
export function medicationDays(periods: MedPeriod[], entries: Entry[], timeZone: string, today: Day): Map<string, Set<Day>> {
  const out = new Map<string, Set<Day>>();
  const set = (id: string) => {
    let s = out.get(id);
    if (!s) out.set(id, (s = new Set()));
    return s;
  };
  for (const p of periods) {
    const s = set(p.medicationId);
    // A deleted medication's span between doses is unknown, so only its dose days count.
    if (!p.deleted) for (let d = p.from; d <= p.to; d = addDays(d, 1)) s.add(d);
  }
  for (const e of entries) {
    if (e.type !== "medication" || !e.medicationId) continue;
    const day = dayOf(e.at, timeZone);
    if (day <= today) set(e.medicationId).add(day);
  }
  return out;
}
