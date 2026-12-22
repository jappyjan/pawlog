import { addDays, diffDays, type Day } from "./dates";
import type { Span } from "./compare";

export type ChangeKind = "food" | "medStart" | "medEnd" | "vet" | "trialStart" | "reintro" | "trialEnd";

/** Something that happened on a day and could explain a change. */
export type ChangeEvent = { id: string; kind: ChangeKind; day: Day; name: string; ingredients?: string[]; approximate?: boolean };

/**
 * Equal windows either side of a change; the change day belongs to "after". While the
 * "after" side has not fully passed, both are shortened.
 */
export function windowsAround(day: Day, size: number, today: Day): { before: Span; after: Span; days: number; shortened: boolean } {
  const days = Math.max(0, Math.min(size, diffDays(day, today) + 1));
  return {
    before: { from: addDays(day, -days), to: addDays(day, -1) },
    after: { from: day, to: addDays(day, days - 1) },
    days,
    shortened: days < size,
  };
}

/** Other changes inside the two windows. */
export function overlapping(changes: ChangeEvent[], chosen: ChangeEvent, before: Span, after: Span): ChangeEvent[] {
  return changes.filter((c) => c.id !== chosen.id && c.day >= before.from && c.day <= after.to).sort((a, b) => a.day.localeCompare(b.day));
}
