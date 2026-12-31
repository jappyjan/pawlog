/** Health checks: what a count, a look and a touch say about a resting dog. */
import { addDays, dayOf, diffDays, type Day } from "./dates";
import { ACT_DAYS, BODY_DAYS, BODY_HEAVY, BODY_THIN, BREATHING_HIGH, PULSE_LOW, PULSE_USUAL, PUPPY_DAYS, SIZE_KG, SUMMARY_DAYS } from "./thresholds";
import type { Entry } from "./types";

export type Vitals = {
  breathing?: number;
  pulse?: number;
  gums?: "pink" | "pale" | "blue" | "red" | "yellow";
  refill?: "fast" | "slow";
  skin?: "fast" | "slow";
  energy?: "normal" | "low" | "veryLow";
  thirst?: "less" | "normal" | "more";
  body?: number;
};

/** What is counted… */
export const RATES = ["breathing", "pulse"] as const;
export type Rate = (typeof RATES)[number];
/** …and what is seen or felt. */
export const SIGNS = ["gums", "refill", "skin", "energy", "thirst", "body"] as const;
export type Sign = (typeof SIGNS)[number];

/* ---------- Breathing and pulse ---------- */

/** What the usual pulse depends on. */
export type Build = { kg: number | null; puppy: boolean };

export const isPuppy = (birthDate: Day | undefined, today: Day) => !!birthDate && diffDays(birthDate, today) < PUPPY_DAYS;

export function usualPulse({ kg, puppy }: Build): readonly [number, number] {
  if (puppy) return PULSE_USUAL.puppy;
  if (kg === null) return PULSE_USUAL.unknown;
  return PULSE_USUAL[kg < SIZE_KG[0] ? "small" : kg > SIZE_KG[1] ? "large" : "medium"];
}

/** The rates still fine at rest. Slow breathing is no concern: fit dogs breathe very slowly in their sleep. */
export const rateLimits = (rate: Rate, build: Build): { low: number; high: number } => (rate === "breathing" ? { low: 0, high: BREATHING_HIGH } : { low: PULSE_LOW, high: usualPulse(build)[1] });

export function rateOff(rate: Rate, value: number, build: Build): "high" | "low" | null {
  const { low, high } = rateLimits(rate, build);
  return value > high ? "high" : value < low ? "low" : null;
}

export type Reading = { value: number; day: Day };

/** The latest count. Not the day's average: counting again is how a high one is checked. */
export function latestRate(entries: Entry[], rate: Rate, timeZone: string, today: Day): Reading | null {
  let latest: Entry | null = null;
  for (const e of entries) if (e.vitals?.[rate] !== undefined && (!latest || e.at >= latest.at) && dayOf(e.at, timeZone) <= today) latest = e;
  return latest && { value: latest.vitals![rate]!, day: dayOf(latest.at, timeZone) };
}

/* ---------- Signs ---------- */

/** Things worth a vet's attention, the most serious one first. `urgent` ones can't wait. */
const FINDINGS = [
  { id: "gumsBlue", sign: "gums", urgent: true, test: (v: Vitals) => v.gums === "blue" },
  { id: "gumsPale", sign: "gums", urgent: true, test: (v: Vitals) => v.gums === "pale" },
  { id: "gumsRed", sign: "gums", urgent: true, test: (v: Vitals) => v.gums === "red" },
  { id: "energyVeryLow", sign: "energy", urgent: true, test: (v: Vitals) => v.energy === "veryLow" },
  { id: "gumsYellow", sign: "gums", urgent: false, test: (v: Vitals) => v.gums === "yellow" },
  { id: "refillSlow", sign: "refill", urgent: false, test: (v: Vitals) => v.refill === "slow" },
  { id: "skinSlow", sign: "skin", urgent: false, test: (v: Vitals) => v.skin === "slow" },
  { id: "energyLow", sign: "energy", urgent: false, test: (v: Vitals) => v.energy === "low" },
  { id: "thirstMore", sign: "thirst", urgent: false, test: (v: Vitals) => v.thirst === "more" },
  { id: "thirstLess", sign: "thirst", urgent: false, test: (v: Vitals) => v.thirst === "less" },
  { id: "bodyThin", sign: "body", urgent: false, test: (v: Vitals) => v.body !== undefined && v.body <= BODY_THIN },
  { id: "bodyHeavy", sign: "body", urgent: false, test: (v: Vitals) => v.body !== undefined && v.body >= BODY_HEAVY },
] as const satisfies { id: string; sign: Sign; urgent: boolean; test: (v: Vitals) => boolean }[];
export type Finding = Omit<(typeof FINDINGS)[number], "test">;

/** What stands out among the signs, the most serious first; each sign at most once. */
export const findingsIn = (v: Vitals): Finding[] => FINDINGS.filter((f) => f.test(v));

/** Whether an entry deserves a second look in the log. The figure is no alarm, and the usual pulse depends on the dog. */
export const vitalsWarning = (v: Vitals | undefined) => !!v && (findingsIn(v).some((f) => f.sign !== "body") || (v.breathing ?? 0) > BREATHING_HIGH);

export type SignNow = { [S in Sign]: { sign: S; value: NonNullable<Vitals[S]>; day: Day; finding: Finding | null; /** Stood out too long ago to act on without another look. */ stale: boolean } }[Sign];
/** Can't wait, as far as is known today. */
export const isUrgent = (s: SignNow) => !!s.finding?.urgent && !s.stale;

/** The latest state of every sign that was checked lately, those that stand out with the most pressing first, and when any was last checked at all. */
export function latestSigns(entries: Entry[], timeZone: string, today: Day): { signs: SignNow[]; found: SignNow[]; lastDay: Day | null } {
  const seen = entries
    .flatMap((e) => (e.vitals ? [{ at: e.at, vitals: e.vitals, day: dayOf(e.at, timeZone) }] : []))
    .filter((c) => c.day <= today)
    .sort((a, b) => b.at - a.at);
  const latest = SIGNS.flatMap((sign) => {
    const from = addDays(today, -((sign === "body" ? BODY_DAYS : SUMMARY_DAYS) - 1));
    const check = seen.find((c) => c.vitals[sign] !== undefined && c.day >= from);
    return check ? [{ sign, value: check.vitals[sign]!, day: check.day }] : [];
  });
  const findings = findingsIn(Object.fromEntries(latest.map((s) => [s.sign, s.value])));
  const signs = latest.map((s) => {
    const finding = findings.find((f) => f.sign === s.sign) ?? null;
    // The figure takes weeks to change.
    return { ...s, finding, stale: !!finding && s.sign !== "body" && s.day <= addDays(today, -ACT_DAYS) } as SignNow;
  });
  const found = findings.flatMap((f) => signs.filter((s) => s.sign === f.sign));
  return { signs, found: [...found.filter(isUrgent), ...found.filter((s) => !isUrgent(s))], lastDay: seen.find((c) => SIGNS.some((s) => c.vitals[s] !== undefined))?.day ?? null };
}

/* ---------- Counting along ---------- */

/** How long to tap along, and how many taps it takes to tell a rate. */
export const COUNTING: Record<Rate, { seconds: number; minTaps: number }> = { breathing: { seconds: 30, minTaps: 4 }, pulse: { seconds: 15, minTaps: 8 } };

/** The rate a minute from the times (in ms) of taps on every breath or beat; null when there are too few. From first to last tap, so it doesn't matter when the counting ends. */
export function tapRate(taps: number[], minTaps: number): number | null {
  const span = taps.length < Math.max(2, minTaps) ? 0 : taps.at(-1)! - taps[0];
  return span > 0 ? Math.round(((taps.length - 1) * 60_000) / span) : null;
}
