import { describe, expect, test } from "vitest";
import { bucketStats } from "./timeline";
import { aroundChange, overall, topicsOf, vitalsAnswer, weeksOf, type RateTopic, type SignsTopic, type TopicInput } from "./topics";
import { ago, at, build, check, TODAY, TZ, weigh } from "./testkit";
import type { Entry } from "./types";
import { findingsIn, isPuppy, latestSigns, rateOff, SIGNS, tapRate, usualPulse, vitalsWarning } from "./vitals";

const input = (entries: Entry[], extra: Partial<TopicInput> = {}): TopicInput => ({ days: build({ entries }), entries, from: ago(181), today: TODAY, timeZone: TZ, goal: {}, behaviours: [], commands: [], ...extra });
const rate = (kind: "breathing" | "pulse", entries: Entry[], extra?: Partial<TopicInput>) => topicsOf(input(entries, extra)).find((x) => x.kind === kind) as RateTopic;
const signs = (entries: Entry[]) => topicsOf(input(entries)).find((x) => x.kind === "signs") as SignsTopic;
const breaths = (from: number, values: number[]) => values.map((breathing, i) => check(ago(from - i), { breathing }));

describe("counting by tapping", () => {
  const every = (ms: number, n: number) => Array.from({ length: n }, (_, i) => 1000 + i * ms);

  test("the rate comes from the time between the taps, not from how long was counted", () => {
    expect(tapRate(every(3000, 11), 4)).toBe(20);
    expect(tapRate(every(3000, 6), 4)).toBe(20);
    expect(tapRate(every(500, 31), 8)).toBe(120);
  });

  test("too few taps tell nothing", () => {
    expect(tapRate([], 4)).toBeNull();
    expect(tapRate(every(3000, 3), 4)).toBeNull();
    expect(tapRate([5], 1)).toBeNull();
    expect(tapRate([5, 5, 5, 5], 4)).toBeNull();
  });
});

describe("the usual pulse", () => {
  test("follows size and age", () => {
    expect(usualPulse({ kg: 5, puppy: false })).toEqual([90, 120]);
    expect(usualPulse({ kg: 10, puppy: false })).toEqual([70, 110]);
    expect(usualPulse({ kg: 25, puppy: false })).toEqual([70, 110]);
    expect(usualPulse({ kg: 32, puppy: false })).toEqual([60, 100]);
    expect(usualPulse({ kg: null, puppy: false })).toEqual([60, 120]);
    expect(usualPulse({ kg: 5, puppy: true })).toEqual([120, 160]);
    expect(isPuppy(ago(364), TODAY)).toBe(true);
    expect(isPuppy(ago(365), TODAY)).toBe(false);
    expect(isPuppy(undefined, TODAY)).toBe(false);
  });

  test("only outside of it, or very slow, is worth a word", () => {
    const large = { kg: 32, puppy: false };
    expect([49, 50, 58, 100, 101].map((n) => rateOff("pulse", n, large))).toEqual(["low", null, null, null, "high"]);
    expect([8, 30, 31].map((n) => rateOff("breathing", n, large))).toEqual([null, null, "high"]);
  });

  test("the last weigh-in decides the size", () => {
    expect(rate("pulse", [weigh(ago(20), 6), check(ago(1), { pulse: 115 })])).toMatchObject({ status: "ok", off: null, limits: { high: 120 } });
    expect(rate("pulse", [weigh(ago(20), 30), check(ago(1), { pulse: 115 })])).toMatchObject({ status: "watch", off: "high", limits: { high: 100 } });
    expect(rate("pulse", [check(ago(1), { pulse: 150 })], { birthDate: ago(100) })).toMatchObject({ status: "ok" });
  });
});

describe("breathing at rest", () => {
  test("a high count is taken back by a calmer one, even on the same day", () => {
    const first = check(ago(1), { breathing: 44 }, 10);
    expect(rate("breathing", [first])).toMatchObject({ status: "watch", off: "high", latest: { value: 44, day: ago(1) } });
    expect(rate("breathing", [check(ago(1), { breathing: 22 }, 11), first])).toMatchObject({ status: "ok", off: null, latest: { value: 22 } });
  });

  test("a clear rise is worth watching while still below the limit", () => {
    expect(rate("breathing", [...breaths(50, [16, 16, 16]), ...breaths(5, [20, 20, 20])])).toMatchObject({ status: "watch", off: null, rate: "up", change: "worse" });
    expect(rate("breathing", [...breaths(50, [16, 16, 16]), ...breaths(5, [19, 19, 19])])).toMatchObject({ status: "ok", rate: "same" });
    expect(rate("breathing", [...breaths(50, [16, 16]), ...breaths(5, [28, 28, 28])])).toMatchObject({ status: "ok", rate: null, change: null });
  });

  test("a pulse that rose within the usual range is not", () => {
    const pulses = (from: number, pulse: number) => [0, 1, 2].map((i) => check(ago(from - i), { pulse }));
    expect(rate("pulse", [...pulses(50, 70), ...pulses(5, 95)])).toMatchObject({ status: "ok", rate: "up", change: "same" });
  });

  test("an old count says nothing about today", () => {
    expect(rate("breathing", breaths(28, [44]))).toMatchObject({ status: "noData", off: null, latest: { value: 44 } });
    expect(rate("breathing", breaths(27, [44]))).toMatchObject({ status: "watch" });
    expect(rate("breathing", [check(ago(-1), { breathing: 44 })])).toMatchObject({ status: "noData", latest: null });
  });

  test("averages of a day's counts fill the charts and the comparison around a change", () => {
    const i = input([check(TODAY, { breathing: 20 }), check(TODAY, { breathing: 24 }), check(ago(8), { pulse: 80 })]);
    expect(weeksOf(i, { kind: "breathing", id: "breathing" }, 2).map((w) => w.value)).toEqual([null, 22]);
    expect(weeksOf(i, { kind: "pulse", id: "pulse" }, 2).map((w) => w.value)).toEqual([80, null]);
    expect(bucketStats(i.days, [{ from: TODAY, to: TODAY, days: [TODAY] }], { kind: "breathing" })).toEqual([{ avg: 22, n: 1 }]);
    const treated = input([...breaths(20, [32, 32, 32]), ...breaths(5, [20, 20, 20])]);
    expect(aroundChange(treated, { kind: "breathing", id: "breathing" }, ago(10))).toEqual({ before: 32, after: 20, change: "down" });
    expect(aroundChange(treated, { kind: "signs", id: "signs" }, ago(10))).toBeNull();
  });
});

describe("signs", () => {
  test("the most serious one goes first, and what is normal is no finding", () => {
    expect(findingsIn({ gums: "pink", refill: "fast", skin: "fast", energy: "normal", thirst: "normal", body: 5, breathing: 60 })).toEqual([]);
    expect(findingsIn({ body: 8, thirst: "more", energy: "veryLow", gums: "blue" }).map((f) => f.id)).toEqual(["gumsBlue", "energyVeryLow", "thirstMore", "bodyHeavy"]);
    expect([3, 4, 6, 7].map((body) => findingsIn({ body })[0]?.id)).toEqual(["bodyThin", undefined, undefined, "bodyHeavy"]);
  });

  test("every sign counts as it was last seen", () => {
    const entries = [check(ago(9), { gums: "pale", skin: "slow" }), check(ago(2), { gums: "pink", energy: "low" })];
    const { signs, found } = latestSigns([...entries].reverse(), TZ, TODAY);
    expect(signs.map((s) => [s.sign, s.value, s.day, s.finding?.id ?? null])).toEqual([
      ["gums", "pink", ago(2), null],
      ["skin", "slow", ago(9), "skinSlow"],
      ["energy", "low", ago(2), "energyLow"],
    ]);
    expect(found.map((s) => s.finding?.id)).toEqual(["skinSlow", "energyLow"]);
    expect(SIGNS.indexOf("gums")).toBe(0);
  });

  test("after some days one that stood out has to be looked at again, except for the figure", () => {
    const seen = (n: number) => signs([check(ago(n), { gums: "pale", refill: "fast", body: 8 })]).signs.map((s) => s.stale);
    expect(seen(1)).toEqual([false, false, false]);
    expect(seen(2)).toEqual([true, false, false]);
    // What can't wait now goes before what was more serious then.
    expect(signs([check(ago(5), { gums: "blue" }), check(TODAY, { energy: "veryLow", thirst: "more" })]).found.map((s) => s.sign)).toEqual(["energy", "gums", "thirst"]);
  });

  test("they run out after four weeks, the figure later", () => {
    const old = (n: number) => signs([check(ago(n), { gums: "pale", body: 8 })]);
    expect(old(27).signs.map((s) => s.sign)).toEqual(["gums", "body"]);
    expect(old(28).signs.map((s) => s.sign)).toEqual(["body"]);
    expect(old(84)).toMatchObject({ signs: [], status: "noData" });
  });

  test("the log marks what needs a second look, but not the figure", () => {
    expect([undefined, { breathing: 30 }, { body: 9 }, { pulse: 180 }].map(vitalsWarning)).toEqual([false, false, false, false]);
    expect([{ breathing: 31 }, { thirst: "less" as const }, { gums: "yellow" as const }].map(vitalsWarning)).toEqual([true, true, true]);
  });
});

describe("the answer on the health page", () => {
  const answer = (entries: Entry[]) => vitalsAnswer([rate("breathing", entries), rate("pulse", entries)], signs(entries));

  test("nothing, old or fine", () => {
    expect(answer([])).toEqual({ answer: "none", status: "noData" });
    expect(answer([check(ago(40), { breathing: 20 })])).toEqual({ answer: "old", status: "noData" });
    expect(answer([check(ago(40), { gums: "pink" })])).toEqual({ answer: "old", status: "noData" });
    expect(answer([check(ago(1), { pulse: 80 })])).toEqual({ answer: "fine", status: "ok" });
    expect(overall(topicsOf(input([check(ago(1), { gums: "pale" })])))).toBe("watch");
  });

  test("what can't wait is told alone, as long as it is recent", () => {
    const told = (vitals: Entry["vitals"], day = TODAY) => {
      const a = answer([check(day, vitals, 9)]);
      return a.answer === "watch" ? [a.urgent, ...a.watch.map((x) => x.kind)] : a.answer;
    };
    expect(told({ breathing: 40, gums: "blue" })).toEqual([true, "signs"]);
    expect(told({ breathing: 40, gums: "blue" }, ago(2))).toEqual([false, "breathing", "signs"]);
    expect(told({ breathing: 40, thirst: "more" })).toEqual([false, "breathing", "signs"]);
    expect(at(TODAY, 9)).toBeLessThan(at(TODAY));
  });
});
