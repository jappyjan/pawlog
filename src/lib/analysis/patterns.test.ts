import { describe, expect, test } from "vitest";
import { addDays, dayRange } from "./dates";
import type { Days } from "./days";
import { compareBehaviour, compareCalories, compareStool, compareWalking, compareWeight, stoolChange } from "./compare";
import { exposure, isWorse, judge, longWalkLimit, measure, occurrence, patterns, WINDOWS, type ExposureWindow, type Factor, type FactorContext } from "./patterns";
import { activity, behaviourRow, stoolRow, usedUnknown, withoutCalories } from "./summary";
import { indexFoods } from "./foods";
import { ago, build, entry, food, item, meal, note, random, TODAY, weigh } from "./testkit";

const ctx = (days: Days, extra: Partial<FactorContext> = {}): FactorContext => ({
  days,
  medicationDays: new Map(),
  longWalk: null,
  treatLimit: 0.1,
  firstDay: ago(400),
  ...extra,
});
const calendar = (n: number) => dayRange(ago(n - 1), TODAY);

type Shape = (r: () => number, n: number) => boolean[];
const streaks = (stay: number, start: number): Shape => (r, n) => {
  let on = false;
  return Array.from({ length: n }, () => (on = r() < (on ? stay : start)));
};
/** Two weeks on average, with two months between: medication courses, or a food fed for a while. */
const courses = streaks(1 - 1 / 14, 1 / 60);
const short = streaks(0.6, 0.2);

/** A dog whose outcome drifts on its own (autocorrelated) and factors that come in streaks. */
function simulate(o: { seed: number; n: number; shape: Shape; drift: number; effect?: number; window: ExposureWindow }) {
  const r = random(o.seed);
  const days = calendar(o.n);
  const on = Array.from({ length: 10 }, () => o.shape(r, o.n));
  let level = 0;
  const behaviours = days.map((day, i) => {
    level = o.drift * level + Math.sqrt(1 - o.drift ** 2) * (r() + r() + r() + r() - 2) * 1.7;
    let hit = 0;
    for (let k = o.window.from; k <= o.window.to; k++) if (on[0][i - k]) hit = o.effect ?? 0;
    return note(day, Math.max(0, Math.min(3, Math.round(1.2 + level * 0.8 + hit))));
  });
  const factors = on.map((_, k): Factor => ({ kind: "medication", id: `m${k}` }));
  const medicationDays = new Map(on.map((series, k) => [`m${k}`, new Set(days.filter((_, i) => series[i]))]));
  return patterns(factors, { kind: "behaviour", id: "lick" }, o.window, ctx(build({ behaviours }), { medicationDays }), days[0], TODAY);
}

describe("patterns", () => {
  // The hardest case: long courses, a two-week window and an outcome that drifts slowly.
  // Over all windows and kinds of streak the share is about 9%, here up to 13%.
  test("false alarms: with no effect, about 10% of dogs have anything stand out", () => {
    const alarms = [0.7, 0.9].map((drift) => {
      let n = 0;
      for (let seed = 1; seed <= 200; seed++) {
        if (simulate({ seed: seed * 7919, n: 365, shape: courses, drift, window: WINDOWS.twoWeeks }).rows.some((x) => x.verdict === "standsOut")) n++;
      }
      return n;
    });
    console.info(`false alarms: ${alarms.join(" and ")} of 200 each`);
    expect(alarms[0] + alarms[1]).toBeLessThanOrEqual(50);
  }, 120_000);

  test("a clear planted effect is found", () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { rows, compared } = simulate({ seed: seed * 104729, n: 182, shape: short, drift: 0.7, effect: 1.2, window: WINDOWS.nextDay });
      expect(compared).toBe(10);
      if (rows[0].factor.id === "m0" && rows[0].verdict === "standsOut") found++;
    }
    expect(found).toBeGreaterThanOrEqual(18);
  });

  test("the bar for standing out rises with the number of comparisons that could be judged", () => {
    const side = { avg: 1, n: 30, loose: null };
    const row = (p: number | null, extra = {}) => ({
      factor: { kind: "food" as const, id: "x" }, outcome: { kind: "behaviour" as const, id: "lick" }, window: WINDOWS.nextDay, with: side, without: side,
      leftOut: 0, periods: 5, unmarked: 0, p, size: p === null ? 0 : 1, meaningful: p !== null, noDaysWithout: false, everyDay: false, ...extra,
    });
    const plain = (n: number) => Array.from({ length: n }, () => row(null));
    expect(judge([row(0.02), ...plain(4)]).rows[0].verdict).toBe("standsOut"); // 0.02 × 5 = 0.1
    expect(judge([row(0.02), ...plain(5)]).rows[0].verdict).toBe("possible");
    expect(judge([row(0.05), ...plain(5)]).rows[0].verdict).toBe("possible");
    expect(judge([row(0.051), ...plain(5)]).rows[0].verdict).toBe("nothing");
    // Rows that cannot be judged are no comparison.
    const { rows, compared } = judge([row(0.02), ...plain(4), row(null, { periods: 2 }), row(null, { with: { ...side, n: 14 } })]);
    expect(compared).toBe(5);
    expect(rows.map((r) => r.verdict)).toEqual(["standsOut", "nothing", "nothing", "nothing", "nothing", "fewPeriods", "tooFew"]);
  });

  test("a difference below a meaningful one is nothing, however regular", () => {
    // 29 of 100 days one point worse after it: 0.29 of the needed 0.3.
    const r = random(5);
    const on = new Set(calendar(400).filter((_, i) => i < 399 && r() < 0.4));
    const verdict = (worse: number) => {
      let k = 0;
      const behaviours = calendar(400).map((d) => note(d, on.has(addDays(d, -1)) && (k++ * 37) % 100 < worse ? 2 : 1));
      return measure({ kind: "medication", id: "m" }, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(build({ behaviours }), { medicationDays: new Map([["m", on]]) }), calendar(400));
    };
    expect(verdict(29)).toMatchObject({ meaningful: false, p: null });
    expect(verdict(31).meaningful).toBe(true);
    expect(verdict(31).p).toBeLessThan(0.05);
  });

  test("a period in which the outcome was never logged is no period", () => {
    const on = new Set([...dayRange(ago(100), ago(80)), ...dayRange(ago(60), ago(50)), ...dayRange(ago(30), ago(15))]);
    const behaviours = calendar(120).filter((d) => d < ago(62) || d > ago(45)).map((d) => note(d, 1));
    const row = measure({ kind: "medication", id: "m" }, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(build({ behaviours }), { medicationDays: new Map([["m", on]]) }), calendar(120));
    expect(row.periods).toBe(2);
  });

  test("stool: more loose days are worse, and so is a score further from ideal", () => {
    const side = (avg: number, loose: number) => ({ avg, loose, n: 20 });
    const worse = (a: ReturnType<typeof side>, b: ReturnType<typeof side>) => isWorse({ with: a, without: b, outcome: { kind: "stool" } });
    expect(worse(side(3, 0.4), side(3, 0.1))).toBe(true);
    expect(worse(side(3, 0.1), side(3, 0.4))).toBe(false);
    expect(worse(side(1, 0), side(2.5, 0))).toBe(true); // too hard
    expect(worse(side(2.5, 0), side(1, 0))).toBe(false);
    const days = calendar(200);
    const r = random(5);
    const on = new Set(days.filter(() => r() < 0.2));
    const entries = days.map((d) => entry("poop", d, { stoolScore: on.has(d) ? 6 : 2 }));
    const { rows } = patterns([{ kind: "medication", id: "m" }], { kind: "stool" }, { from: 0, to: 0 }, ctx(build({ entries }), { medicationDays: new Map([["m", on]]) }), days[0], TODAY);
    expect(rows[0]).toMatchObject({ verdict: "standsOut", with: { loose: 1 }, without: { loose: 0 } });
    expect(isWorse(rows[0])).toBe(true);
  });

  test("one long course is one period, however strong the difference", () => {
    const course = new Set(dayRange(ago(30), ago(10)));
    const behaviours = calendar(120).map((d) => note(d, course.has(addDays(d, -1)) ? 3 : 0));
    const row = judge([measure({ kind: "medication", id: "ab" }, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(build({ behaviours }), { medicationDays: new Map([["ab", course]]) }), calendar(120))]).rows[0];
    expect(row).toMatchObject({ periods: 1, verdict: "fewPeriods", meaningful: true });
  });

  test("too few days, and eaten every day", () => {
    const foods = [food("k", { ingredients: ["duck"] })];
    const entries = calendar(60).map((d) => meal(d, [item("k")]));
    const behaviours = calendar(60).map((d) => note(d, 1));
    const days = build({ entries, behaviours, foods });
    const row = judge([measure({ kind: "ingredient", id: "duck" }, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(days), calendar(60))]).rows[0];
    expect(row).toMatchObject({ verdict: "tooFew", everyDay: true });
    expect(row.without.n).toBe(0);
    expect(row.unmarked).toBeGreaterThan(0);
  });

  test("only ingredients and foods are called eaten almost every day", () => {
    const days = build({ entries: calendar(60).map((d) => entry("walk", d, { durationMin: 90 })), behaviours: calendar(60).map((d) => note(d, 1)) });
    const factor = { kind: "longWalk", id: "longWalk" } as const;
    const row = judge([measure(factor, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, { ...ctx(days), longWalk: 10 }, calendar(60))]).rows[0];
    expect(row.with.n).toBeGreaterThanOrEqual(15);
    expect(row.without.n).toBe(0);
    expect(row.everyDay).toBe(false);
  });

  test("exposure: one occurrence is enough; absence needs enough known days", () => {
    const none = Array<boolean | null>(14).fill(false);
    const at = (a: (boolean | null)[], w = WINDOWS.twoWeeks) => exposure([...a, null], a.length, w);
    expect(at(none)).toBe(false);
    expect(at([...none.slice(3), null, null, null])).toBeNull(); // 11 of 14 known
    expect(at([...none.slice(2), null, null])).toBe(false); // 12 of 14
    expect(at([true, ...Array(13).fill(null)])).toBe(true);
    expect(at([false, null, false], WINDOWS.threeDays)).toBeNull();
    // Stool looks at the same day too.
    expect(exposure([false, false, true], 2, WINDOWS.stool)).toBe(true);
    expect(exposure([false, false, true], 2, WINDOWS.nextDay)).toBe(false);
  });

  test("unknown food days are left out and counted", () => {
    const foods = [food("k", { ingredients: ["duck"] }), food("q")];
    const entries = calendar(40).map((d, i) => meal(d, [item(i % 2 ? "k" : "q")]));
    const days = build({ entries, behaviours: calendar(40).map((d) => note(d, 1)), foods });
    const row = measure({ kind: "ingredient", id: "duck" }, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(days), calendar(40));
    expect(row.without.n).toBe(0);
    expect(row.leftOut).toBeGreaterThan(15);
  });

  test("loose stool is not a factor for the stool outcome", () => {
    const r = patterns([{ kind: "looseStool", id: "loose" }], { kind: "stool" }, WINDOWS.stool, ctx(build({})), ago(30), TODAY);
    expect(r.rows).toHaveLength(0);
  });

  test("a long walk is a single walk, and one without a duration could have been long", () => {
    const days = build({
      entries: [
        entry("walk", ago(3), { durationMin: 40 }), entry("walk", ago(3), { durationMin: 40 }),
        entry("walk", ago(2), { durationMin: 70 }), entry("walk", ago(2)),
        entry("walk", ago(1), { durationMin: 20 }), entry("walk", ago(1)),
      ],
    });
    const long = occurrence({ kind: "longWalk", id: "longWalk" }, ctx(days, { longWalk: 60 }));
    expect([3, 2, 1, 0].map((n) => long(ago(n)))).toEqual([false, true, null, null]);
  });

  test("fed on fewer than four of five days is not 'almost every day', even without days to compare", () => {
    const foods = [food("k", { ingredients: ["duck"] }), food("q", { ingredients: ["rice"] })];
    const row = (every: number) => {
      const entries = calendar(100).map((d, i) => meal(d, [item(i % 10 < every ? "k" : "q")]));
      return measure({ kind: "ingredient", id: "duck" }, { kind: "behaviour", id: "lick" }, WINDOWS.twoWeeks, ctx(build({ entries, foods, behaviours: calendar(100).map((d) => note(d, 1)) })), calendar(100));
    };
    expect(row(8)).toMatchObject({ noDaysWithout: true, everyDay: true });
    expect(row(7)).toMatchObject({ noDaysWithout: true, everyDay: false });
  });

  test("long walks are longer than the dog's own upper quartile", () => {
    const entries = calendar(20).map((d, i) => entry("walk", d, { durationMin: i + 1 }));
    expect(longWalkLimit(build({ entries }))).toBeCloseTo(15.25);
    expect(longWalkLimit(build({ entries: entries.slice(0, 5) }))).toBeNull();
  });
});

describe("comparisons and summary rows", () => {
  const span = (a: number, b: number) => ({ from: ago(a), to: ago(b) });

  test("behaviour needs seven days a side and a change of 0.3", () => {
    const behaviours = [...Array.from({ length: 10 }, (_, i) => note(ago(40 + i), 2)), ...Array.from({ length: 7 }, (_, i) => note(ago(i), 1))];
    const days = build({ behaviours });
    expect(compareBehaviour(days, "lick", span(55, 30), span(27, 0))).toMatchObject({ change: "better", before: { n: 10 }, after: { n: 7 } });
    expect(compareBehaviour(days, "lick", span(55, 30), span(5, 0)).change).toBeNull();
    expect(behaviourRow(days, "lick", TODAY).status).toBe("ok");
    expect(behaviourRow(build({ behaviours: behaviours.slice(0, 3) }), "lick", TODAY).status).toBe("noData");
  });

  test("differences just below and at their threshold", () => {
    const days = (before: number[], after: number[]) => build({ behaviours: [...before.map((v, i) => note(ago(28 + i), v)), ...after.map((v, i) => note(ago(i), v))] });
    const ten = (ones: number) => Array.from({ length: 10 }, (_, i) => (i < ones ? 1 : 0));
    expect(compareBehaviour(days(ten(0), ten(2)), "lick", span(55, 28), span(27, 0)).change).toBe("same");
    expect(compareBehaviour(days(ten(0), ten(3)), "lick", span(55, 28), span(27, 0)).change).toBe("worse");
    expect(compareBehaviour(days(ten(3), ten(0)), "lick", span(55, 28), span(27, 0)).change).toBe("better");
    expect(stoolChange({ avg: 2.5, loose: 0.1 }, { avg: 2.5, loose: 0.24 })).toBe("same");
    expect(stoolChange({ avg: 2.5, loose: 0.1 }, { avg: 2.5, loose: 0.25 })).toBe("worse");
    expect(stoolChange({ avg: 2.5, loose: 0 }, { avg: 2.95, loose: 0 })).toBe("same");
    expect(stoolChange({ avg: 2.5, loose: 0 }, { avg: 3, loose: 0 })).toBe("worse");
    expect(stoolChange({ avg: 1, loose: 0 }, { avg: 2, loose: 0 })).toBe("better");
  });

  test("walking and calories need a clear change, and walks without a duration are unknown", () => {
    const walks = (from: number, n: number, durationMin?: number) => Array.from({ length: n }, (_, i) => entry("walk", ago(from + i), { durationMin }));
    const change = (a: number, b?: number) => compareWalking(build({ entries: [...walks(28, 10, a), ...walks(0, 10, b)] }), span(55, 28), span(27, 0));
    expect(change(100, 114).change).toBe("same");
    expect(change(100, 115).change).toBe("up");
    expect(change(100, 85).change).toBe("down");
    expect(change(100)).toMatchObject({ change: null, after: { avg: null, n: 0 } });

    const fed = (from: number, n: number, kcal: number) => Array.from({ length: n }, (_, i) => meal(ago(from + i), [item("k", kcal)]));
    const kcal = (b: number, n = 10, marks: string[] = []) => compareCalories(build({ entries: [...fed(28, 10, 1000), ...fed(1, n, b)], marks }), span(55, 28), span(27, 0), TODAY);
    expect(kcal(1040)).toMatchObject({ change: "same", estimate: true });
    // Unmarked days may miss meals: they can be the higher side, never the lower one.
    const before = dayRange(ago(37), ago(28));
    const after = dayRange(ago(10), ago(1));
    expect(kcal(1050)).toMatchObject({ change: null, unsure: true });
    expect(kcal(500, 10, before)).toMatchObject({ change: null, unsure: true });
    expect(kcal(1050, 10, before)).toMatchObject({ change: "up", unsure: false, estimate: true });
    expect(kcal(900, 10, after)).toMatchObject({ change: "down", unsure: false });
    expect(kcal(1050, 6, before)).toMatchObject({ change: null, unsure: false });
    // Six marked days are too few to compare by themselves; seven are enough.
    expect(kcal(1050, 10, [1, 2, 3, 4, 5, 6].map(ago)).after.n).toBe(10);
    expect(kcal(1050, 10, [1, 2, 3, 4, 5, 6, 7].map(ago)).after.n).toBe(7);
  });

  test("minutes stay unknown on a day with a walk that has none", () => {
    const a = activity(build({ entries: [entry("walk", ago(1), { durationMin: 30 }), entry("walk", ago(2), { durationMin: 30 }), entry("walk", ago(2))] }), span(27, 0));
    expect(a.walks).toEqual({ avg: 1.5, n: 2 });
    expect(a.minutes).toEqual({ avg: 30, n: 1 });
  });

  test("names what keeps days out of the calorie figures", () => {
    const foods = indexFoods([food("a", { kcalPer: undefined }), food("b"), food("oil", { kind: "supplement", kcalPer: undefined })]);
    const bare = (id: string) => ({ foodId: id, name: id, qty: 10, unit: "g" as const });
    const entries = [meal(ago(1), [bare("a"), bare("b"), bare("oil")]), meal(ago(2), [{ name: "Scraps" }]), meal(ago(3), [bare("a")]), meal(ago(4), [{ name: "Whole meal" }], { kcal: 300 })];
    expect(withoutCalories(entries, foods)).toEqual(["a", "Scraps", "Whole meal"]);
  });

  test("a running trial compares with its baseline", () => {
    const trial = { mode: "avoid" as const, ingredients: ["beef"], start: ago(60), weeks: 8, status: "active" as const, reintros: [], manualSlips: [], ignoredSlips: [] };
    const behaviours = [...Array.from({ length: 10 }, (_, i) => note(ago(61 + i), 0)), ...Array.from({ length: 10 }, (_, i) => note(ago(i), 1))];
    expect(behaviourRow(build({ behaviours }), "lick", TODAY, trial)).toMatchObject({ againstBaseline: true, change: "worse", status: "watch" });
  });

  test("stool by loose share or mean score; warning signs always surface", () => {
    const stools = (from: number, n: number, score: number) => Array.from({ length: n }, (_, i) => entry("poop", ago(from + i), { stoolScore: score }));
    const days = build({ entries: [...stools(30, 10, 2), ...stools(0, 8, 3), ...stools(8, 2, 6)] });
    expect(compareStool(days, span(55, 28), span(27, 0))).toMatchObject({ change: "worse", looseBefore: 0, looseAfter: 0.2 });
    expect(stoolRow(build({ entries: [entry("poop", ago(1), { stoolColor: "black" })] }), TODAY)).toMatchObject({ status: "watch", warnings: 1 });
  });

  test("weight needs two weigh-ins a side and 1% of body weight", () => {
    const days = build({ entries: [weigh(ago(40), 20), weigh(ago(30), 20), weigh(ago(10), 19.7), weigh(ago(0), 19.7)] });
    expect(compareWeight(days, span(55, 28), span(27, 0)).change).toBe("down");
    expect(compareWeight(days, span(35, 28), span(27, 0)).change).toBeNull();
  });

  test("untagged and unlisted foods that were actually eaten, most used first", () => {
    const foods = indexFoods([food("a"), food("b"), food("c", { ingredients: [] }), food("unused")]);
    const entries = [meal(ago(1), [item("b")]), meal(ago(2), [item("b"), item("a"), item("c")]), meal(ago(3), [{ name: "Leftovers" }])];
    const u = usedUnknown(entries, foods);
    expect(u.untagged.map((x) => [x.food.id, x.uses])).toEqual([["b", 2], ["a", 1]]);
    expect(u.unlisted).toEqual([{ name: "Leftovers", uses: 1 }]);
  });
});
