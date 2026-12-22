import { dayRange, type Day } from "./dates";
import type { Days } from "./days";
import { stoolChange } from "./compare";
import { metricValue } from "./metrics";
import {
  ALMOST_EVERY_DAY,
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
  /** Minutes above which a walk is long for this dog. */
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
        if (!w || ctx.longWalk === null) return null;
        // A walk without a duration could have been a long one.
        return w.durations.some((min) => min > ctx.longWalk!) ? true : w.durations.length === w.n ? false : null;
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

/** The upper quartile of this dog's own walks, in minutes. */
export function longWalkLimit(days: Days): number | null {
  const xs = [...days.values()].flatMap((d) => d.walk?.durations ?? []).sort((a, b) => a - b);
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
  /** Separate periods of exposure during which the outcome was logged. */
  periods: number;
  /** Usable days not marked as fully logged, so food may be missing items. */
  unmarked: number;
  /** Chance of so large a difference by accident; null unless the difference is meaningful. */
  p: number | null;
  /** The difference in units of a meaningful one. */
  size: number;
  meaningful: boolean;
  verdict: Verdict;
  /** Too few days without this food or ingredient, though enough with it. */
  noDaysWithout: boolean;
  /** …because it is eaten (almost) every day. */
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

/** The size of a difference in units of a meaningful one: 1 and more is meaningful. */
const sizeOf = (d: { score: number; loose: number }, stool: boolean) =>
  stool ? Math.max(Math.abs(d.score) / STOOL_SCORE_CHANGE, Math.abs(d.loose) / LOOSE_SHARE_CHANGE) : Math.abs(d.score) / BEHAVIOUR_CHANGE;

/**
 * How often an equally large difference appears when the exposure series is slid (and
 * mirrored) against the outcome. Both keep their own streaks, so consecutive days are not
 * treated as independent evidence. Every shift counts, also those close to the real
 * alignment: leaving out the most similar ones would make chance look rarer than it is.
 */
function shiftTest(s: Series, stool: boolean): number | null {
  const size = (d: { score: number; loose: number }) => sizeOf(d, stool);
  const real = split(s, 0, false);
  if (!real) return null;
  const observed = size(real) - 1e-9;
  const n = s.value.length;
  let tries = 0;
  let asLarge = 0;
  for (const mirrored of [false, true]) {
    for (let shift = 0; shift < n; shift++) {
      if (!mirrored && shift === 0) continue;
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
    if (exposed[i] === false) inPeriod = false;
    const v = value[i];
    if (v === null) return;
    // A period in which the outcome was never logged is no evidence.
    if (exposed[i] && !inPeriod) {
      periods++;
      inPeriod = true;
    }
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
  const stool = outcome.kind === "stool";
  const size = enough ? sizeOf({ score: withStats.avg! - without.avg!, loose: stool ? withStats.loose! - without.loose! : 0 }, stool) : 0;
  const meaningful = enough && size >= 1 - 1e-9;
  const isFood = factor.kind === "ingredient" || factor.kind === "food";
  const noDaysWithout = isFood && b.n < MIN_PATTERN_DAYS && a.n >= MIN_PATTERN_DAYS;
  const fed = isFood ? calendar.filter((d) => ctx.days.get(d)?.food).length : 0;
  return {
    factor,
    outcome,
    window,
    with: withStats,
    without,
    leftOut,
    periods,
    unmarked,
    // Without a meaningful difference no verdict depends on it.
    p: meaningful ? shiftTest({ value, loose, exposed }, stool) : null,
    size,
    meaningful,
    noDaysWithout,
    everyDay: noDaysWithout && occurred.filter((o) => o === true).length >= fed * ALMOST_EVERY_DAY,
  };
}

const RANK: Record<Verdict, number> = { standsOut: 4, possible: 3, nothing: 2, fewPeriods: 1, tooFew: 0 };

/**
 * Gives each comparison its verdict, correcting for how many were made, and orders them
 * strongest first with "too few days" last.
 */
export function judge(rows: Omit<PatternRow, "verdict" | "strength">[]): { rows: PatternRow[]; compared: number } {
  const enough = (r: (typeof rows)[number]) => r.with.n >= MIN_PATTERN_DAYS && r.without.n >= MIN_PATTERN_DAYS;
  const compared = rows.filter((r) => enough(r) && r.periods >= MIN_EPISODES).length;
  const out = rows.map((r): PatternRow => {
    let verdict: Verdict;
    if (!enough(r)) verdict = "tooFew";
    else if (r.periods < MIN_EPISODES) verdict = "fewPeriods";
    else if (r.meaningful && r.p! * compared <= FAMILY_ALPHA) verdict = "standsOut";
    else if (r.meaningful && r.p! <= POSSIBLE_P) verdict = "possible";
    else verdict = "nothing";
    return { ...r, verdict, strength: RANK[verdict] + (r.p === null ? Math.min(1, r.size) * 0.5 : 1 - r.p / 2) * 0.99 };
  });
  return { rows: out.sort((a, b) => b.strength - a.strength), compared };
}

/** Compare every factor with one outcome over [from, to]. */
export function patterns(factors: Factor[], outcome: Outcome, window: ExposureWindow, ctx: FactorContext, from: Day, to: Day) {
  const calendar = dayRange(from, to);
  return judge(factors.filter((f) => !(outcome.kind === "stool" && f.kind === "looseStool")).map((f) => measure(f, outcome, window, ctx, calendar)));
}

/** Whether days with the factor were worse than days without. */
export function isWorse({ with: a, without: b, outcome }: Pick<PatternRow, "with" | "without" | "outcome">): boolean {
  if (a.avg === null || b.avg === null) return false;
  if (outcome.kind === "behaviour") return a.avg > b.avg;
  return stoolChange({ avg: b.avg, loose: b.loose! }, { avg: a.avg, loose: a.loose! }) === "worse";
}
