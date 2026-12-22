import { TZDate } from "@date-fns/tz";

/** A calendar day, "YYYY-MM-DD". All day arithmetic is on calendar dates, never on milliseconds. */
export type Day = string;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(timeZone, f);
  }
  return f;
}

const SLOT = 15 * 60_000;
const daysBySlot = new Map<string, Map<number, Day>>();

/**
 * The calendar day an instant falls on in a timezone. Formatting is slow and the analysis
 * asks many thousands of times, so the answer is kept per quarter of an hour: no timezone
 * starts a day anywhere else.
 */
export function dayOf(ts: number, timeZone: string): Day {
  let days = daysBySlot.get(timeZone);
  if (!days) daysBySlot.set(timeZone, (days = new Map()));
  const slot = Math.floor(ts / SLOT);
  let day = days.get(slot);
  if (!day) days.set(slot, (day = formatter(timeZone).format(ts)));
  return day;
}

const toUtc = (day: Day) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

export function addDays(day: Day, n: number): Day {
  const d = new Date(toUtc(day));
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d.getTime());
}

/** b − a in calendar days. */
export const diffDays = (a: Day, b: Day) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);

/** Every day in [from, to]; empty when `to` is before `from`. */
export function dayRange(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 0 = Monday … 6 = Sunday. */
export const weekday = (day: Day) => (new Date(toUtc(day)).getUTCDay() + 6) % 7;
export const startOfWeek = (day: Day) => addDays(day, -weekday(day));

/** "YYYY-MM" */
export const monthOfDay = (day: Day) => day.slice(0, 7);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return fromUtc(Date.UTC(y, m - 1 + n, 1)).slice(0, 7);
}

/** The instant a day starts in a timezone. */
export function startOfDayIn(day: Day, timeZone: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new TZDate(y, m - 1, d, timeZone).getTime();
}

/** A local Date for formatting a calendar day; noon, so no DST change can move it. */
export function dayToDate(day: Day): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
