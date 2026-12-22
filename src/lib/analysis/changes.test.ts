import { describe, expect, test } from "vitest";
import { overlapping, windowsAround, type ChangeEvent } from "./beforeAfter";
import { changeEvents, changeFor } from "./changes";
import { trialComparison } from "./trialCompare";
import { addDays, dayRange } from "./dates";
import { indexFoods } from "./foods";
import { medicationDays, medicationPeriods, type MedInfo } from "./meds";
import { detectSwitches, knownSwitches, mainFoodDays, mergeSwitches } from "./switches";
import { buckets } from "./buckets";
import { foodPeriods, joinsWeights } from "./timeline";
import { ago, at, build, entry, food, item, meal, note, TODAY, TZ } from "./testkit";
import { checkItems, latestSpan, reintroSpans, substituteSpans, trialSlips, trialStep, wouldBreak, type Trial } from "./trial";
import type { Entry } from "./types";

const foods = [
  food("A"),
  food("B"),
  food("C"),
  food("snack", { kind: "treat" }),
  food("roo", { ingredients: ["kangaroo", "potato"] }),
  food("beefy", { ingredients: ["beef", "rice"] }),
  food("horse", { ingredients: ["horse"] }),
  food("plain", { ingredients: [] }),
  food("untagged"),
];
const index = indexFoods(foods);
const switchesFor = (entries: Entry[]) => detectSwitches(mainFoodDays(entries, index, TZ, TODAY));
/** One meal a day, each day fed with the foods `pick` returns. */
const fed = (from: number, to: number, pick: (i: number) => string[]) =>
  dayRange(ago(from), ago(to)).map((d, i) => meal(d, pick(i).map((f) => item(f))));

describe("food switches", () => {
  test("a clean switch is one switch", () => {
    const s = switchesFor([...fed(60, 31, () => ["A"]), ...fed(30, 0, () => ["B"])]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ day: ago(30), approximate: false, to: [{ key: "B" }], from: [{ key: "A" }] });
  });

  test("a gradual transition of 7 to 10 days is one switch", () => {
    for (const length of [7, 10]) {
      const s = switchesFor([...fed(60, 40, () => ["A"]), ...fed(39, 40 - length, () => ["A", "B"]), ...fed(39 - length, 0, () => ["B"])]);
      expect(s).toHaveLength(1);
      expect(s[0]).toMatchObject({ day: ago(39), from: [{ key: "A" }], to: [{ key: "B" }] });
    }
  });

  test("a single substitute day is none", () => {
    expect(switchesFor([...fed(60, 31, () => ["A"]), ...fed(30, 30, () => ["B"]), ...fed(29, 0, () => ["A"])])).toHaveLength(0);
  });

  test("a sample or two beforehand does not hide the switch, nor become its date", () => {
    const s = switchesFor([...fed(60, 36, () => ["A"]), ...fed(35, 35, () => ["A", "B"]), ...fed(34, 31, () => ["A"]), ...fed(30, 0, () => ["B"])]);
    expect(s).toEqual([expect.objectContaining({ day: ago(30), from: [{ key: "A", name: "A" }] })]);
  });

  test("a daily rotation is none", () => {
    expect(switchesFor(fed(60, 0, (i) => [i % 2 ? "B" : "A"]))).toHaveLength(0);
  });

  test("a switch hidden by a logging gap is one switch with an approximate date", () => {
    const s = switchesFor([...fed(60, 40, () => ["A"]), ...fed(20, 0, () => ["B"])]);
    expect(s).toEqual([expect.objectContaining({ day: ago(20), approximate: true })]);
  });

  test("a switch at the start of a view needs the history before it", () => {
    const entries = [...fed(60, 31, () => ["A"]), ...fed(30, 0, () => ["B"])];
    expect(knownSwitches(entries, index, TZ, TODAY, [], [])).toEqual([expect.objectContaining({ day: ago(30), previous: "A" })]);
    expect(knownSwitches(entries.filter((e) => e.at >= at(ago(30))), index, TZ, TODAY, [], [])).toEqual([]);
  });

  test("the food lane ignores a rejected change", () => {
    const main = mainFoodDays([...fed(60, 41, () => ["A"]), ...fed(40, 0, () => ["B"])], index, TZ, TODAY);
    const rejected = mergeSwitches(detectSwitches(main), [], [{ id: "x", day: ago(40), key: "B" }]);
    expect(foodPeriods(rejected, main, ago(50), TODAY)).toEqual([{ name: "A", from: ago(50), to: TODAY }]);
  });

  test("a marker from before the range does not override what the meals show", () => {
    const main = mainFoodDays(fed(60, 0, () => ["A"]), index, TZ, TODAY);
    const old = mergeSwitches([], [{ id: "m", day: ago(300), foodName: "Marked" }], []);
    expect(foodPeriods(old, main, ago(50), TODAY)).toEqual([{ name: "A", from: ago(50), to: TODAY }]);
    expect(foodPeriods(old, [], ago(50), TODAY)).toEqual([{ name: "Marked", from: ago(50), to: TODAY }]);
  });

  test("a marker without a previous food keeps what was eaten before it", () => {
    const main = mainFoodDays(fed(60, 0, () => ["A"]), index, TZ, TODAY);
    const marker = mergeSwitches([], [{ id: "m", day: ago(20), foodName: "Marked" }], []);
    expect(foodPeriods(marker, main, ago(50), TODAY)).toEqual([
      { name: "A", from: ago(50), to: ago(21) },
      { name: "Marked", from: ago(20), to: TODAY, approximate: false },
    ]);
  });

  test("treats and supplements are not main foods", () => {
    expect(switchesFor([...fed(60, 31, () => ["A"]), ...fed(30, 0, () => ["A", "snack"])])).toHaveLength(0);
  });

  test("a dismissal holds when the typed food is added to the list later", () => {
    const entries = [...fed(60, 31, () => ["A"]), ...dayRange(ago(30), TODAY).map((d) => meal(d, [{ name: "New Food", kcal: 500 }]))];
    const later = indexFoods([...foods, food("n1", { name: "New food" })]);
    const dismissal = { id: "x", day: ago(30), key: "name:new food" };
    expect(knownSwitches(entries, index, TZ, TODAY, [], [dismissal])).toEqual([expect.objectContaining({ key: "name:new food", dismissedId: "x" })]);
    expect(knownSwitches(entries, later, TZ, TODAY, [], [dismissal])).toEqual([expect.objectContaining({ key: "n1", dismissedId: "x" })]);
  });

  test("a marker within a week replaces the detection; dismissed ones can be restored", () => {
    const detected = switchesFor([...fed(60, 31, () => ["A"]), ...fed(30, 0, () => ["B"])]);
    const marker = { id: "m", day: ago(25), foodName: "B" };
    expect(mergeSwitches(detected, [marker], [])).toEqual([expect.objectContaining({ source: "manual", day: ago(25) })]);
    expect(mergeSwitches(detected, [{ ...marker, day: ago(10) }], [])).toHaveLength(2);
    expect(mergeSwitches(detected, [], [{ id: "x", day: ago(30), key: "B" }])[0]).toMatchObject({ source: "detected", dismissedId: "x" });
  });
});

const trial: Trial = {
  mode: "only",
  ingredients: ["kangaroo", "potato"],
  start: ago(30),
  weeks: 8,
  status: "active",
  reintros: [],
  manualSlips: [],
  ignoredSlips: [],
};

describe("food trials", () => {
  test("an allowed-only trial with a past start shows the right week and finds earlier slips", () => {
    expect(trialStep(trial, TODAY)).toEqual({ step: "trial", week: 5, weeks: 8 });
    const entries = [
      meal(ago(31), [item("beefy")]), // before the start
      meal(ago(29), [item("beefy")]),
      meal(ago(10), [item("roo"), item("plain")]),
      meal(ago(5), [item("untagged")]),
      meal(ago(4), [{ name: "something" }]),
      meal(ago(3), [item("beefy")], { appetite: "none" }),
      entry("meal", ago(2)),
    ];
    const { slips, unchecked } = trialSlips(trial, entries, index, TZ, TODAY);
    expect(slips).toEqual([expect.objectContaining({ source: "meal", day: ago(29), foods: ["beefy"], ingredients: ["beef", "rice"], ignored: false })]);
    expect(unchecked.map((u) => u.day)).toEqual([ago(2), ago(4), ago(5)]);
  });

  test("past the planned length the week keeps counting; manual and removed slips", () => {
    expect(trialStep({ ...trial, start: ago(70) }, TODAY)).toMatchObject({ week: 11, weeks: 8 });
    const e = meal(ago(2), [item("beefy")]);
    const { slips } = trialSlips({ ...trial, ignoredSlips: [e.id], manualSlips: [{ id: "s", day: ago(1), text: "found a bone" }] }, [e], index, TZ, TODAY);
    expect(slips).toEqual([expect.objectContaining({ source: "manual" }), expect.objectContaining({ source: "meal", ignored: true })]);
  });

  test("avoid mode flags only the avoided ingredients", () => {
    const avoid: Trial = { ...trial, mode: "avoid", ingredients: ["beef"] };
    expect(checkItems(avoid, [item("horse"), item("beefy"), item("untagged")], index, TODAY)).toEqual({
      breaks: [{ name: "beefy", ingredients: ["beef"] }],
      unknown: ["untagged"],
    });
  });

  test("reintroduced ingredients are no slip during that step only", () => {
    const t: Trial = {
      ...trial,
      start: ago(70),
      reintros: [
        { id: "1", ingredients: ["horse"], start: ago(14), weeks: 1 },
        { id: "2", ingredients: ["beef", "rice"], start: ago(7), weeks: 2 },
      ],
    };
    expect(checkItems(t, [item("horse")], index, ago(20)).breaks).toHaveLength(1);
    expect(checkItems(t, [item("horse")], index, ago(10)).breaks).toHaveLength(0);
    expect(checkItems(t, [item("horse")], index, ago(3)).breaks).toHaveLength(1);
    expect(checkItems(t, [item("beefy")], index, ago(3)).breaks).toHaveLength(0);
    expect(trialStep(t, TODAY)).toMatchObject({ step: "reintro", week: 2, reintro: { id: "2" } });
    expect(reintroSpans(t, t.reintros[0], TODAY)).toEqual({ before: { from: ago(28), to: ago(15) }, after: { from: ago(14), to: ago(8) } });
  });

  test("a finished trial stops counting at its end", () => {
    const t: Trial = { ...trial, status: "stopped", endedOn: ago(20) };
    expect(trialSlips(t, [meal(ago(5), [item("beefy")])], index, TZ, TODAY).slips).toHaveLength(0);
    expect(trialStep(t, TODAY)).toMatchObject({ week: 2 });
  });

  test("without a baseline, the first two weeks against the latest two once they differ", () => {
    expect(substituteSpans({ ...trial, start: ago(26) }, TODAY)).toBeNull();
    expect(substituteSpans(trial, TODAY)).toEqual({ before: { from: ago(30), to: ago(17) }, after: { from: ago(13), to: TODAY } });
    expect(latestSpan(trial, TODAY)).toEqual({ from: ago(27), to: TODAY });
  });
});

describe("before and after", () => {
  test("equal windows, the change day after; both shortened while running", () => {
    expect(windowsAround(ago(40), 28, TODAY)).toEqual({ before: { from: ago(68), to: ago(41) }, after: { from: ago(40), to: ago(13) }, days: 28, shortened: false });
    const short = windowsAround(ago(9), 28, TODAY);
    expect(short).toMatchObject({ days: 10, shortened: true, before: { from: ago(19), to: ago(10) }, after: { from: ago(9), to: TODAY } });
  });

  test("other changes in the window are named", () => {
    const c = (id: string, day: string): ChangeEvent => ({ id, kind: "vet", day, name: id });
    const chosen = c("x", ago(30));
    const w = windowsAround(chosen.day, 14, TODAY);
    expect(overlapping([chosen, c("in", ago(40)), c("late", ago(17)), c("out", ago(3))], chosen, w.before, w.after).map((e) => e.id)).toEqual(["in", "late"]);
  });
});

describe("medication periods", () => {
  const med: MedInfo = { id: "m", name: "Tablet", active: true, createdAt: at(ago(20)) };
  const periods = (m: MedInfo, entries: Entry[] = []) => medicationPeriods([m], entries, TZ, TODAY);

  test("start date, else first dose, else creation (approximate)", () => {
    expect(periods({ ...med, startedOn: ago(30) })[0]).toMatchObject({ from: ago(30), to: TODAY, approximate: false, ongoing: true });
    expect(periods(med, [entry("medication", ago(25), { medicationId: "m" })])[0]).toMatchObject({ from: ago(25), approximate: false });
    expect(periods(med)[0]).toMatchObject({ from: ago(20), approximate: true });
    expect(periods({ ...med, endsOn: ago(10) })[0]).toMatchObject({ to: ago(10), ongoing: false });
  });

  test("a pause ends the bar; resuming starts a new one", () => {
    const paused = { ...med, startedOn: ago(30), pauses: [{ from: at(ago(20)), to: at(ago(10)) }] };
    expect(periods(paused).map((p) => [p.from, p.to])).toEqual([[ago(30), ago(20)], [ago(10), TODAY]]);
    expect(periods({ ...med, active: false, pauses: [{ from: at(ago(5)) }] })).toEqual([expect.objectContaining({ to: ago(5), ongoing: false })]);
  });

  test("paused before pauses were recorded: it ends, roughly, with the last dose", () => {
    const entries = [entry("medication", ago(20), { medicationId: "m" }), entry("medication", ago(12), { medicationId: "m" })];
    expect(medicationPeriods([{ ...med, active: false, startedOn: ago(30) }], entries, TZ, TODAY)).toEqual([expect.objectContaining({ from: ago(30), to: ago(12), approximateEnd: true, ongoing: false })]);
  });

  test("resumed after such a pause, the end before it stays rough", () => {
    const resumed = { ...med, startedOn: ago(30), pauses: [{ from: at(ago(12)), to: at(ago(4)), approximate: true }] };
    expect(periods(resumed).map((p) => [p.from, p.to, p.approximateEnd])).toEqual([[ago(30), ago(12), true], [ago(4), TODAY, false]]);
  });

  test("a dose with a mistyped year does not start a course centuries ago", () => {
    const doses = [entry("medication", "0202-05-03", { medicationId: "m" }), entry("medication", ago(8), { medicationId: "m" })];
    expect(periods(med, doses)[0].from).toBe(ago(8));
  });

  test("doses of a deleted medication stay", () => {
    const entries = [entry("medication", ago(9), { medicationId: "gone" }), entry("medication", ago(3), { medicationId: "gone" })];
    const p = medicationPeriods([], entries, TZ, TODAY);
    expect(p).toEqual([expect.objectContaining({ deleted: true, from: ago(9), to: ago(3) })]);
    expect(medicationDays(p, entries, TZ, TODAY).get("gone")).toEqual(new Set([ago(9), ago(3)]));
    expect(medicationDays(periods({ ...med, startedOn: ago(2) }), [], TZ, TODAY).get("m")).toEqual(new Set([ago(2), addDays(ago(2), 1), TODAY]));
  });
});

describe("trial comparisons", () => {
  const lick = (from: number, to: number, severity: number) => dayRange(ago(from), ago(to)).map((d) => note(d, severity));

  test("compares with the baseline when there is one", () => {
    const days = build({ behaviours: [...lick(50, 31, 2), ...lick(30, 0, 1)] });
    expect(trialComparison(days, trial, { kind: "behaviour", id: "lick" }, TODAY)).toMatchObject({ hasBaseline: true, basis: "baseline", result: { change: "better" } });
  });

  test("states a missing baseline and falls back to the first against the latest two weeks", () => {
    const days = build({ behaviours: [...lick(30, 17, 2), ...lick(13, 0, 0)] });
    expect(trialComparison(days, trial, { kind: "behaviour", id: "lick" }, TODAY)).toMatchObject({ hasBaseline: false, basis: "substitute", result: { change: "better" } });
    expect(trialComparison(build({}), trial, { kind: "stool" }, TODAY)).toEqual({ hasBaseline: false, basis: null, result: null });
  });
});

test("changes list food switches, medication, vet visits and trials by day", () => {
  const list = changeEvents({
    switches: [{ source: "manual", id: "m", day: ago(20), foodName: "B", approximate: false }],
    periods: [{ medicationId: "p", name: "Tablet", deleted: false, from: ago(30), to: ago(10), approximate: false, approximateEnd: false, ongoing: false }],
    entries: [entry("vet", ago(25), { notes: "check-up" })],
    trials: [{ ...trial, id: "t", start: ago(40) }],
    timeZone: TZ,
    today: TODAY,
  });
  expect(list.map((c) => c.kind)).toEqual(["trialStart", "medStart", "vet", "food", "medEnd"]);
});

test("a factor's change: the latest course, or the switch that brought the food in", () => {
  const switches = [
    { source: "detected" as const, day: ago(10), foodName: "roo", previous: "beefy", approximate: false, key: "roo" },
    { source: "manual" as const, id: "m", day: ago(40), foodId: "beefy", foodName: "beefy", previous: "plain", approximate: false as const },
    { source: "detected" as const, day: ago(60), foodName: "horse", approximate: false, key: "horse", dismissedId: "x" },
  ];
  const course = (id: string, from: number, to: number) => ({ medicationId: id, name: id, deleted: false, from: ago(from), to: ago(to), approximate: false, approximateEnd: false, ongoing: false });
  const list = changeEvents({ switches, periods: [course("p", 50, 45), course("p", 20, 15), course("q", 12, 11)], entries: [], trials: [], timeZone: TZ, today: TODAY });
  const at = (kind: string, id: string) => list.find((c) => c.id === changeFor({ kind, id }, list, switches, index))?.day;
  expect(at("medication", "p")).toBe(ago(20));
  expect(at("food", "roo")).toBe(ago(10));
  expect(at("ingredient", "kangaroo")).toBe(ago(10));
  expect(at("ingredient", "beef")).toBe(ago(40));
  expect(at("ingredient", "rice")).toBe(ago(40)); // brought in, rather than taken away later
  expect(at("food", "plain")).toBe(ago(40)); // only taken away
  expect(at("ingredient", "horse")).toBeUndefined(); // dismissed
  expect(at("longWalk", "longWalk")).toBeUndefined();
});

test("food that would break a new trial: not allowed, or nobody knows", () => {
  const entries = [meal(ago(31), [item("horse")]), meal(ago(5), [item("beefy"), item("roo")]), meal(ago(4), [item("beefy"), item("untagged")]), meal(ago(3), [{ name: "Scraps " }]), meal(ago(2), [item("horse")], { appetite: "none" })];
  expect(wouldBreak(trial, entries, index, TZ, TODAY).map((r) => [r.name, r.bad])).toEqual([["beefy", ["beef", "rice"]], ["untagged", null], ["Scraps", null]]);
});

test("weights more than six weeks apart are not joined, also from a range starting late in a week", () => {
  // 2026-03-01 is a Sunday, so the first bucket holds a single day.
  const bins = buckets("2026-03-01", "2026-12-20");
  expect(bins[0].days).toHaveLength(1);
  expect(joinsWeights(bins, 0, 6)).toBe(true);
  expect(joinsWeights(bins, 0, bins.length - 1)).toBe(false);
});
