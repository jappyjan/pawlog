import { describe, expect, test } from "vitest";
import { addDays, dayRange } from "./dates";
import type { Days } from "./days";
import { compareBehaviour, compareStool, compareWeight } from "./compare";
import { exposure, judge, longWalkLimit, measure, patterns, WINDOWS, type Factor, type FactorContext } from "./patterns";
import { behaviourRow, stoolRow, usedUnknown } from "./summary";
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

/** A dog whose outcome drifts on its own (autocorrelated) and factors that come in streaks. */
function simulate(seed: number, n: number, factors: number, effect = 0) {
  const r = random(seed);
  const days = dayRange(ago(n - 1), TODAY);
  const on = Array.from({ length: factors }, () => {
    let state = false;
    return days.map(() => (state = r() < (state ? 0.6 : 0.2)));
  });
  let level = 1;
  const behaviours = days.map((day, i) => {
    level = 0.7 * level + 0.3 * 1.2 + (r() - 0.5) * 0.9;
    const hit = effect && (on[0][i - 1] ?? false) ? effect : 0;
    return note(day, Math.max(0, Math.min(3, Math.round(level + hit))));
  });
  const list: Factor[] = on.map((_, k) => ({ kind: "medication", id: `m${k}` }));
  const medicationDays = new Map(on.map((series, k) => [`m${k}`, new Set(days.filter((_, i) => series[i]))]));
  return { days: build({ behaviours }), list, medicationDays };
}

const run = (s: ReturnType<typeof simulate>, n: number) =>
  patterns(s.list, { kind: "behaviour", id: "lick" }, WINDOWS.nextDay, ctx(s.days, { medicationDays: s.medicationDays }), ago(n - 1), TODAY);

describe("patterns", () => {
  test("false alarms: with no effect, at most about 10% of dogs have anything stand out", () => {
    let alarms = 0;
    for (let seed = 1; seed <= 200; seed++) if (run(simulate(seed * 7919, 182, 10), 182).rows.some((x) => x.verdict === "standsOut")) alarms++;
    console.info(`false alarms: ${alarms} of 200`);
    expect(alarms).toBeLessThanOrEqual(20);
  }, 120_000);

  test("a clear planted effect is found", () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { rows, compared } = run(simulate(seed * 104729, 182, 10, 1.2), 182);
      expect(compared).toBe(10);
      if (rows[0].factor.id === "m0" && rows[0].verdict === "standsOut") found++;
    }
    expect(found).toBeGreaterThanOrEqual(18);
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
