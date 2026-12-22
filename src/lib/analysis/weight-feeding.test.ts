import { describe, expect, test } from "vitest";
import { addDays } from "./dates";
import { averageIntake, feedingDay, feedingVerdict, feedingWindow, intakeBetween, intakeVsGoal } from "./feeding";
import { ago, build, entry, food, item, meal, TODAY, weigh } from "./testkit";
import { weightTrend, weightVerdict, type Goal } from "./weight";

/** Weekly weigh-ins over the last 8 weeks, ending today. */
const series = (end: number, perWeek: number) => Array.from({ length: 8 }, (_, i) => ({ day: ago((7 - i) * 7), kg: end - (7 - i) * perWeek }));

describe("weight trend", () => {
  test("needs three weigh-ins over at least two weeks", () => {
    expect(weightTrend([{ day: ago(20), kg: 20 }, { day: ago(1), kg: 19 }], TODAY).trend).toBe("unknown");
    expect(weightTrend([{ day: ago(10), kg: 20 }, { day: ago(5), kg: 19.8 }, { day: ago(1), kg: 19.6 }], TODAY).trend).toBe("unknown");
    expect(weightTrend([{ day: ago(14), kg: 20 }, { day: ago(7), kg: 19.8 }, { day: ago(0), kg: 19.6 }], TODAY).trend).toBe("falling");
  });

  test("only the last eight weeks count; rate in kg and share per week", () => {
    const t = weightTrend([{ day: ago(200), kg: 40 }, ...series(20, -0.2)], TODAY);
    expect(t.perWeekKg).toBeCloseTo(-0.2);
    expect(t.perWeekShare).toBeCloseTo(-0.01);
    expect(t.count).toBe(8);
  });
});

describe("weight verdict", () => {
  const range: Goal = { minKg: 18, maxKg: 20 };
  const v = (kg: number, perWeek: number, direction: Goal["direction"], goal = range) => weightVerdict(series(kg, perWeek), { ...goal, direction }, TODAY);

  test("lose: right way, wrong way, flat, in range, past range", () => {
    const on = v(23, -0.2, "lose");
    expect(on).toMatchObject({ state: "onTrack", etaDays: 105, ok: true, overAYear: false });
    expect(on.etaDay).toBe(addDays(TODAY, 105));
    expect(v(23, 0.2, "lose")).toMatchObject({ state: "wrongWay", etaDays: null, ok: false });
    expect(v(23, 0.01, "lose")).toMatchObject({ state: "flat", etaDays: null });
    expect(v(19, -0.2, "lose")).toMatchObject({ state: "inRange", suggestMaintain: true, etaDays: null });
    expect(v(17, -0.2, "lose")).toMatchObject({ state: "past", suggestMaintain: true });
  });

  test("gain: right way, wrong way, flat, in range, past range", () => {
    expect(v(16, 0.2, "gain")).toMatchObject({ state: "onTrack", etaDays: 70 });
    expect(v(16, -0.1, "gain")).toMatchObject({ state: "wrongWay", etaDays: null });
    expect(v(16, 0, "gain")).toMatchObject({ state: "flat" });
    expect(v(19, 0.1, "gain")).toMatchObject({ state: "inRange", suggestMaintain: true });
    expect(v(22, 0.1, "gain")).toMatchObject({ state: "past" });
  });

  test("maintain: steady, drifting, moving back, wrong way, stuck outside", () => {
    expect(v(19, 0, "maintain")).toMatchObject({ state: "steady", ok: true, suggestMaintain: false });
    expect(v(19, 0.2, "maintain")).toMatchObject({ state: "drifting", ok: false });
    expect(v(22, -0.2, "maintain")).toMatchObject({ state: "onTrack", etaDays: 70 });
    expect(v(16, 0.2, "maintain")).toMatchObject({ state: "onTrack" });
    expect(v(22, 0.2, "maintain")).toMatchObject({ state: "wrongWay" });
    expect(v(22, 0, "maintain")).toMatchObject({ state: "flat", etaDays: null });
  });

  test("more than a year away gets no date", () => {
    expect(v(40, -0.2, "lose")).toMatchObject({ overAYear: true, etaDay: null });
  });

  test("without a goal the trend is still there", () => {
    expect(weightVerdict(series(20, -0.2), {}, TODAY)).toMatchObject({ state: "noGoal", trend: "falling", ok: true });
    expect(weightVerdict([], { direction: "lose" }, TODAY)).toMatchObject({ state: "none", ok: null });
    expect(weightVerdict([{ day: TODAY, kg: 25 }], { ...range, direction: "lose" }, TODAY)).toMatchObject({ state: "fewData", etaDays: null });
  });

  test("fast or unintended loss suggests the vet", () => {
    expect(v(20, -0.5, "lose", { minKg: 15, maxKg: 16 }).vet).toBe("fastLoss");
    expect(v(23, -0.2, "lose").vet).toBeNull();
    const drop = [{ day: ago(25), kg: 20 }, { day: ago(1), kg: 18.8 }];
    expect(weightVerdict(drop, { direction: "maintain" }, TODAY).vet).toBe("unintendedLoss");
    expect(weightVerdict(drop, {}, TODAY).vet).toBe("unintendedLoss");
    expect(weightVerdict(drop, { direction: "lose" }, TODAY).vet).toBeNull();
    // Too few weigh-ins for a trend, and still worth a look.
    expect(weightVerdict(drop, { direction: "maintain" }, TODAY)).toMatchObject({ state: "fewData", ok: false });
    // Losing on purpose, but already below the range.
    expect(weightVerdict(drop, { direction: "lose", minKg: 19.5, maxKg: 21 }, TODAY).vet).toBe("unintendedLoss");
    // Exactly 5% is not more than 5%.
    expect(weightVerdict([{ day: ago(25), kg: 20 }, { day: ago(1), kg: 19 }], {}, TODAY).vet).toBeNull();
  });

  test("flat below a quarter percent a week, not at it", () => {
    expect(weightTrend(series(20, 0.0499), TODAY).trend).toBe("flat");
    expect(weightTrend(series(20, 0.0501), TODAY).trend).toBe("rising");
  });

  test("with only one end of the range set, a loss or gain aims for it", () => {
    expect(v(23, -0.2, "lose", { minKg: 20 })).toMatchObject({ state: "onTrack", position: "above", etaDays: 105 });
    expect(v(16, 0.2, "gain", { maxKg: 18 })).toMatchObject({ state: "onTrack", position: "below", etaDays: 70 });
    // Holding the aimed-for weight, a little to either side of it, is fine.
    expect(v(20.05, 0, "lose", { minKg: 20 })).toMatchObject({ state: "inRange", ok: true });
    expect(v(17.95, 0, "gain", { maxKg: 18 })).toMatchObject({ state: "inRange", ok: true });
    expect(v(19, 0, "maintain", { minKg: 18 })).toMatchObject({ state: "steady", position: "in" });
  });

  test("a weigh-in from long ago does not say where the weight is now", () => {
    expect(weightVerdict([{ day: ago(100), kg: 19 }], { ...range, direction: "lose" }, TODAY)).toMatchObject({ state: "fewData", position: null, ok: null });
    expect(weightVerdict([{ day: ago(55), kg: 19 }], { ...range, direction: "lose" }, TODAY).state).toBe("inRange");
  });
});

describe("feeding table", () => {
  const marked = (avg: number | null) => ({ mode: "marked" as const, avg });
  const est = (avg: number | null) => ({ mode: "estimate" as const, avg });
  const goal = 1000;
  const f = feedingVerdict;

  test("on goal is within 5 percent", () => {
    expect(intakeVsGoal(1049, goal)).toBe("on");
    expect(intakeVsGoal(1051, goal)).toBe("over");
    expect(intakeVsGoal(949, goal)).toBe("under");
    expect(intakeVsGoal(900, undefined)).toBeNull();
  });

  test("moving as wanted: right amount whatever the intake", () => {
    for (const [direction, trend] of [["lose", "falling"], ["gain", "rising"], ["maintain", "flat"]] as const) {
      expect(f({ direction, trend, intake: marked(1000), goal })).toMatchObject({ answer: "right", goalIsEstimate: false });
      expect(f({ direction, trend, intake: marked(1400), goal })).toMatchObject({ answer: "right", goalIsEstimate: true });
    }
  });

  test("rising although lose or maintain is wanted", () => {
    for (const direction of ["lose", "maintain"] as const) {
      expect(f({ direction, trend: "rising", intake: marked(800), goal }).answer).toBe("moreOrMissing");
      expect(f({ direction, trend: "rising", intake: marked(1000), goal }).answer).toBe("moreOrMissing");
      expect(f({ direction, trend: "rising", intake: marked(1200), goal }).answer).toBe("moreThanNeeded");
    }
  });

  test("flat although lose is wanted", () => {
    for (const kcal of [800, 1000, 1200]) expect(f({ direction: "lose", trend: "flat", intake: marked(kcal), goal }).answer).toBe("notLosing");
  });

  test("falling although gain or maintain is wanted", () => {
    for (const direction of ["gain", "maintain"] as const) {
      expect(f({ direction, trend: "falling", intake: marked(800), goal })).toMatchObject({ answer: "notEnough", vet: false });
      expect(f({ direction, trend: "falling", intake: marked(1200), goal })).toMatchObject({ answer: "notEnough", vet: true });
    }
  });

  test("flat although gain is wanted", () => {
    expect(f({ direction: "gain", trend: "flat", intake: marked(1000), goal }).answer).toBe("notGaining");
  });

  test("unknown trend compares on paper only; no goal or no data falls back", () => {
    expect(f({ direction: "lose", trend: "unknown", intake: marked(1200), goal })).toMatchObject({ answer: "paper", vsGoal: "over" });
    expect(f({ direction: undefined, trend: "falling", intake: marked(1200), goal }).answer).toBe("weightOnly");
    expect(f({ direction: "lose", trend: "falling", intake: marked(null), goal }).answer).toBe("weightOnly");
    expect(f({ direction: "lose", trend: "unknown", intake: marked(null), goal }).answer).toBe("noData");
    expect(f({ direction: undefined, trend: "unknown", intake: marked(null), goal }).answer).toBe("noData");
  });

  test("inside or beyond the goal range the weight card and the feeding card agree", () => {
    const g: Goal = { minKg: 18, maxKg: 20 };
    const both = (kg: number, perWeek: number, direction: "lose" | "gain" | "maintain") => {
      const w = weightVerdict(series(kg, perWeek), { ...g, direction }, TODAY);
      return [w.ok, f({ direction, trend: w.trend, position: w.position, intake: marked(1000), goal }).answer];
    };
    expect(both(23, -0.2, "lose")).toEqual([true, "right"]);
    expect(both(23, 0, "lose")).toEqual([false, "notLosing"]);
    expect(both(19, 0, "lose")).toEqual([true, "right"]); // reached and holding
    expect(both(17, 0.1, "lose")).toEqual([false, "right"]); // too light, on the way back
    expect(both(17, -0.2, "lose")).toEqual([false, "notEnough"]);
    expect(both(22, 0.2, "gain")).toEqual([false, "moreOrMissing"]);
    expect(both(22, -0.1, "maintain")).toEqual([true, "right"]); // back to the range
    expect(both(22, 0, "maintain")).toEqual([false, "notLosing"]);
    expect(both(16, 0, "maintain")).toEqual([false, "notGaining"]);
  });

  test("an estimate never concludes too little, but may conclude more than the goal", () => {
    const tooLittle = ["notEnough", "notGaining"];
    for (const direction of ["lose", "gain", "maintain"] as const)
      for (const trend of ["rising", "falling", "flat", "unknown"] as const)
        for (const kcal of [300, 1000, 1500]) {
          const r = f({ direction, trend, intake: est(kcal), goal });
          expect(tooLittle).not.toContain(r.answer);
          expect(r.vsGoal).toBe(kcal > 1050 ? "over" : null);
        }
    expect(f({ direction: "gain", trend: "falling", intake: est(500), goal }).answer).toBe("fallingMayMissMeals");
    expect(f({ direction: "lose", trend: "rising", intake: est(1500), goal }).answer).toBe("moreThanNeeded");
  });
});

describe("intake", () => {
  const foods = [food("k"), food("chew", { kind: "treat" })];
  const fed = (n: number, kcal = 500) => Array.from({ length: n }, (_, i) => meal(ago(i + 1), [item("k", kcal)]));

  test("with five marked days only those count; otherwise all known days, as an estimate", () => {
    const entries = [...fed(10, 500), ...[1, 2, 3, 4, 5].map((i) => meal(ago(i), [item("k", 500)]))];
    const marks = [1, 2, 3, 4, 5].map((i) => ago(i));
    const w = intakeBetween(build({ entries, foods, marks }), ago(28), ago(1), TODAY);
    expect(w).toMatchObject({ mode: "marked", avg: 1000 });
    expect(w.days).toHaveLength(5);
    const e = intakeBetween(build({ entries, foods, marks: marks.slice(1) }), ago(28), ago(1), TODAY);
    expect(e).toMatchObject({ mode: "estimate", avg: 750 });
    expect(e.days).toHaveLength(10);
  });

  test("unlogged days are skipped, never zero; below five days there is no average", () => {
    const w = intakeBetween(build({ entries: fed(4), foods }), ago(28), ago(1), TODAY);
    expect(w.avg).toBeNull();
    expect(w.days).toHaveLength(4);
  });

  test("today counts only once marked, and then ends the window", () => {
    const entries = [meal(TODAY, [item("k")])];
    expect(feedingDay(build({ entries, foods }), TODAY, TODAY)).toBeNull();
    expect(feedingWindow(build({ entries, foods }), TODAY)).toEqual({ from: ago(28), to: ago(1) });
    const marked = build({ entries, foods, marks: [TODAY] });
    expect(feedingDay(marked, TODAY, TODAY)).toMatchObject({ kcal: 500 });
    expect(feedingWindow(marked, TODAY)).toEqual({ from: ago(27), to: TODAY });
  });

  test("a marked day without meals is 0 kcal; unknown calories exclude a day and are counted", () => {
    const entries = [meal(ago(2), [item("k")]), meal(ago(2), [{ name: "scraps" }])];
    const days = build({ entries, foods, marks: [ago(1), ago(2)] });
    expect(feedingDay(days, ago(1), TODAY)).toMatchObject({ kcal: 0, marked: true });
    expect(feedingDay(days, ago(2), TODAY)).toBe("unknown");
    expect(intakeBetween(days, ago(28), ago(1), TODAY).excludedUnknown).toBe(1);
  });

  test("treat share and uneaten days", () => {
    const entries = fed(5, 450).concat([1, 2, 3, 4, 5].map((i) => meal(ago(i), [item("chew", 50)])), entry("meal", ago(1), { appetite: "some", kcal: 0 }));
    const w = intakeBetween(build({ entries, foods }), ago(28), ago(1), TODAY);
    expect(w.treatShare).toBeCloseTo(0.1);
    expect(w.uneatenDays).toBe(1);
  });

  test("a week uses its marked days if it has any, and skips unlogged ones", () => {
    const days = build({ entries: [meal(ago(1), [item("k", 900)]), meal(ago(2), [item("k", 700)]), meal(ago(3), [item("k", 100)], { mealKind: "treat" })], marks: [ago(2)] });
    expect(averageIntake(days, [ago(1), ago(3), ago(4)], TODAY)).toEqual({ n: 2, avg: 500, treats: 50, estimate: true });
    expect(averageIntake(days, [ago(1), ago(2), ago(3)], TODAY)).toEqual({ n: 1, avg: 700, treats: 0, estimate: false });
    expect(averageIntake(days, [ago(9)], TODAY)).toEqual({ n: 0, avg: null, treats: null, estimate: false });
  });

  test("weigh-ins of one day are averaged", () => {
    expect(build({ entries: [weigh(ago(1), 20), weigh(ago(1), 21)] }).get(ago(1))!.weight).toEqual({ sum: 41, n: 2 });
  });
});
