import { dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { metricValue } from "./metrics";
import {
  BEHAVIOUR_CHANGE,
  FAMILY_ALPHA,
  KNOWN_SHARE,
  LOOSE_SHARE_CHANGE,
  MIN_EPISODES,
  MIN_PATTERN_DAYS,
  POSSIBLE_P,
  SHORT_WINDOW,
  STOOL_SCORE_CHANGE,
} from "./thresholds";

export type FactorKind = "ingredient" | "food" | "medication" | "longWalk" | "treats" | "looseStool";
export type Factor = { kind: FactorKind; id: string };

/** The days before a day in which a factor counts: offsets `from`…`to` back from it. */
export type ExposureWindow = { from: number; to: number };
export const WINDOWS = {
  /** Stool: the same day or the two before. */
  stool: { from: 0, to: 2 },
  nextDay: { from: 1, to: 1 },
  threeDays: { from: 1, to: 3 },
  twoWeeks: { from: 1, to: 14 },
} satisfies Record<string, ExposureWindow>;

export type Outcome = { kind: "behaviour"; id: string } | { kind: "stool" };

/** Whether a factor happened on a day: true, false, or null when the day does not tell. */
export type Occurrence = (day: Day) => boolean | null;

export type FactorContext = {
  days: Days;
  medicationDays: Map<string, Set<Day>>;
  /** Minutes above which a day's walking is long for this dog. */
  longWalk: number | null;
  treatLimit: number;
  firstDay: Day;
};

export function occurrence(factor: Factor, ctx: FactorContext): Occurrence {
  const { days } = ctx;
  switch (factor.kind) {
    case "ingredient":
    case "food":
      return (day) => {
        const f = days.get(day)?.food;
        if (!f) return null;
        const eaten = factor.kind === "food" ? f.foods.has(factor.id) : f.ingredients.has(factor.id);
        // One known exposure is enough; "not eaten" needs every item to be known.
        return eaten ? true : f.known ? false : null;
      };
    case "medication": {
      const taken = ctx.medicationDays.get(factor.id);
      return (day) => (day < ctx.firstDay ? null : !!taken?.has(day));
    }
    case "longWalk":
      return (day) => {
        const w = days.get(day)?.walk;
        return w && ctx.longWalk !== null ? w.minutes > ctx.longWalk : null;
      };
    case "treats":
      return (day) => {
        const d = days.get(day);
        if (!d?.food || d.food.unknownKcal || d.food.kcal <= 0) return null;
        return d.food.treatKcal / d.food.kcal > ctx.treatLimit;
      };
    case "looseStool":
      return (day) => days.get(day)?.stool?.loose ?? null;
  }
}

/** The dog's own upper quartile of walking minutes. */
export function longWalkLimit(days: Days): number | null {
  const xs = [...days.values()]
    .filter((d) => d.walk)
    .map((d) => d.walk!.minutes)
    .sort((a, b) => a - b);
  if (xs.length < MIN_PATTERN_DAYS) return null;
  const pos = (xs.length - 1) * 0.75;
  const lo = Math.floor(pos);
  return xs[lo] + (xs[Math.ceil(pos)] - xs[lo]) * (pos - lo);
}

/** Exposure of one day given what happened in its window. */
export function exposure(occurred: (boolean | null)[], i: number, window: ExposureWindow): boolean | null {
  const length = window.to - window.from + 1;
  let known = 0;
  for (let k = window.from; k <= window.to; k++) {
    const v = i - k >= 0 ? occurred[i - k] : null;
    if (v) return true;
    if (v === false) known++;
  }
  const needed = length <= SHORT_WINDOW ? length : Math.ceil(length * KNOWN_SHARE);
  return known >= needed ? false : null;
}

export type Verdict = "tooFew" | "nothing" | "possible" | "standsOut" | "fewPeriods";

export type PatternRow = {
  factor: Factor;
  outcome: Outcome;
  window: ExposureWindow;
  with: { avg: number | null; n: number; loose: number | null };
  without: { avg: number | null; n: number; loose: number | null };
  /** Outcome days left out because exposure is unknown. */
  leftOut: number;
  /** Separate periods of exposure. */
  periods: number;
  /** Usable days not marked as fully logged, so food may be missing items. */
  unmarked: number;
  p: number | null;
  meaningful: boolean;
  verdict: Verdict;
  /** Eaten (almost) every day: nothing to compare with. */
  everyDay: boolean;
  /** For ordering: larger is stronger. */
  strength: number;
};

type Series = { value: (number | null)[]; loose: (number | null)[]; exposed: (boolean | null)[] };

/** Sums for both groups with the exposure series shifted by `shift` days (circularly). */
function split(s: Series, shift: number, mirrored: boolean) {
  const n = s.value.length;
  let na = 0, sa = 0, la = 0, nb = 0, sb = 0, lb = 0;
  for (let i = 0; i < n; i++) {
    const v = s.value[i];
    if (v === null) continue;
    const e = s.exposed[((mirrored ? n - 1 - i : i) + shift) % n];
    if (e === null) continue;
    if (e) {
      na++;
      sa += v;
      la += s.loose[i] ?? 0;
    } else {
      nb++;
      sb += v;
      lb += s.loose[i] ?? 0;
    }
  }
  return na && nb ? { score: sa / na - sb / nb, loose: la / na - lb / nb } : null;
}

/**
 * How often an equally large difference appears when the exposure series is slid (and
 * mirrored) against the outcome. Both keep their own streaks, so consecutive days are not
 * treated as independent evidence.
 */
function shiftTest(s: Series, window: ExposureWindow, stool: boolean): number | null {
  const size = (d: { score: number; loose: number }) =>
    stool ? Math.max(Math.abs(d.score) / STOOL_SCORE_CHANGE, Math.abs(d.loose) / LOOSE_SHARE_CHANGE) : Math.abs(d.score);
  const real = split(s, 0, false);
  if (!real) return null;
  const observed = size(real) - 1e-9;
  const n = s.value.length;
  let tries = 0;
  let asLarge = 0;
  for (const mirrored of [false, true]) {
    for (let shift = 0; shift < n; shift++) {
      // Shifts close to the real alignment are not independent of it.
      if (!mirrored && Math.min(shift, n - shift) <= window.to) continue;
      const d = split(s, shift, mirrored);
      if (!d) continue;
      tries++;
      if (size(d) >= observed) asLarge++;
    }
  }
  return tries ? (1 + asLarge) / (1 + tries) : null;
}

/** Everything about a comparison that does not depend on how many were made. */
export function measure(factor: Factor, outcome: Outcome, window: ExposureWindow, ctx: FactorContext, calendar: Day[]): Omit<PatternRow, "verdict" | "strength"> {
  const happens = occurrence(factor, ctx);
  const occurred = calendar.map(happens);
  const exposed = calendar.map((_, i) => exposure(occurred, i, window));
  const value = calendar.map((d) => metricValue(ctx.days.get(d), outcome));
  const loose = calendar.map((d) => (ctx.days.get(d)?.stool ? Number(ctx.days.get(d)!.stool!.loose) : null));
  const group = () => ({ n: 0, sum: 0, loose: 0 });
  const a = group();
  const b = group();
  let leftOut = 0;
  let unmarked = 0;
  let periods = 0;
  let inPeriod = false;
  calendar.forEach((day, i) => {
    // Only a day known to be without it ends a period.
    if (exposed[i] === true) {
      if (!inPeriod) periods++;
      inPeriod = true;
    } else if (exposed[i] === false) inPeriod = false;
    const v = value[i];
    if (v === null) return;
    if (exposed[i] === null) return void leftOut++;
    const g = exposed[i] ? a : b;
    g.n++;
    g.sum += v;
    if (outcome.kind === "stool") g.loose += loose[i] ?? 0;
    if (!ctx.days.get(day)?.marked) unmarked++;
  });
  const out = (g: typeof a) => ({ n: g.n, avg: g.n ? g.sum / g.n : null, loose: outcome.kind === "stool" && g.n ? g.loose / g.n : null });
  const enough = a.n >= MIN_PATTERN_DAYS && b.n >= MIN_PATTERN_DAYS;
  const withStats = out(a);
  const without = out(b);
  const meaningful =
    enough &&
    (outcome.kind === "stool"
      ? Math.abs(withStats.avg! - without.avg!) >= STOOL_SCORE_CHANGE - 1e-9 || Math.abs(withStats.loose! - without.loose!) >= LOOSE_SHARE_CHANGE - 1e-9
      : Math.abs(withStats.avg! - without.avg!) >= BEHAVIOUR_CHANGE - 1e-9);
  return {
    factor,
    outcome,
    window,
    with: withStats,
    without,
    leftOut,
    periods,
    unmarked,
    p: enough ? shiftTest({ value, loose, exposed }, window, outcome.kind === "stool") : null,
    meaningful,
    everyDay: (factor.kind === "ingredient" || factor.kind === "food") && b.n < MIN_PATTERN_DAYS && a.n >= MIN_PATTERN_DAYS,
  };
}

const RANK: Record<Verdict, number> = { standsOut: 4, possible: 3, nothing: 2, fewPeriods: 1, tooFew: 0 };

/**
 * Gives each comparison its verdict, correcting for how many were made, and orders them
 * strongest first with "too few days" last.
 */
export function judge(rows: Omit<PatternRow, "verdict" | "strength">[]): { rows: PatternRow[]; compared: number } {
  const compared = rows.filter((r) => r.p !== null && r.periods >= MIN_EPISODES).length;
  const out = rows.map((r): PatternRow => {
    let verdict: Verdict;
    if (r.with.n < MIN_PATTERN_DAYS || r.without.n < MIN_PATTERN_DAYS) verdict = "tooFew";
    else if (r.periods < MIN_EPISODES) verdict = "fewPeriods";
    else if (r.meaningful && r.p! * compared <= FAMILY_ALPHA) verdict = "standsOut";
    else if (r.meaningful && r.p! <= POSSIBLE_P) verdict = "possible";
    else verdict = "nothing";
    return { ...r, verdict, strength: RANK[verdict] + (r.p === null ? 0 : 1 - r.p) * 0.99 };
  });
  return { rows: out.sort((a, b) => b.strength - a.strength), compared };
}

/** Compare every factor with one outcome over [from, to]. */
export function patterns(factors: Factor[], outcome: Outcome, window: ExposureWindow, ctx: FactorContext, from: Day, to: Day) {
  const calendar = dayRange(from, to);
  return judge(factors.filter((f) => !(outcome.kind === "stool" && f.kind === "looseStool")).map((f) => measure(f, outcome, window, ctx, calendar)));
}
