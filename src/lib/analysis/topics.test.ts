import { describe, expect, test } from "vitest";
import { dayRange } from "./dates";
import { aroundChange, behaviourAnswer, blocks, changesFor, overall, stoolWarningIn, topicsOf, trainingAnswer, trainingTopic, watchFirst, weeksOf, type BehaviourTopic, type TopicInput, type Try } from "./topics";
import { ago, at, build, entry, food, item, meal, note, TODAY, TZ, weigh } from "./testkit";
import type { Trial } from "./trial";
import type { BehaviourEntry, Entry, FoodInfo } from "./types";

type Extra = Partial<Omit<TopicInput, "days" | "entries">> & { entries?: Entry[]; notes?: BehaviourEntry[]; foods?: FoodInfo[]; marks?: string[] };
const input = ({ entries = [], notes = [], foods = [], marks = [], ...rest }: Extra = {}): TopicInput => ({
  days: build({ entries, behaviours: notes, foods, marks }),
  entries,
  from: ago(181),
  today: TODAY,
  timeZone: TZ,
  goal: {},
  behaviours: [],
  commands: [],
  ...rest,
});
const span = (from: number, to: number) => dayRange(ago(from), ago(to));
const topic = <K extends string>(i: TopicInput, id: K) => topicsOf(i).find((x) => x.id === id)!;
const poop = (day: string, stoolScore?: number, extra: Partial<Entry> = {}) => entry("poop", day, { stoolScore, ...extra });

describe("topics of a dog without data", () => {
  test("say so instead of being fine", () => {
    const list = topicsOf(input({ behaviours: [{ id: "lick", name: "Licking" }], commands: [{ id: "sit", name: "Sit", tries: [] }] }));
    expect(list.map((x) => [x.kind, x.status, x.change])).toEqual([
      ["behaviour", "noData", null],
      ["stool", "noData", null],
      ["weight", "noData", null],
      ["food", "noData", null],
      ["walking", "noData", null],
      ["breathing", "noData", null],
      ["pulse", "noData", null],
      ["signs", "noData", null],
      ["training", "noData", null],
    ]);
    expect(overall(list)).toBe("noData");
  });
});

describe("behaviour", () => {
  const lick = { id: "lick", name: "Licking" };
  const phases = (before: number, now: number) => [...span(55, 28).map((d) => note(d, before)), ...span(27, 0).map((d) => note(d, now))];

  test("a large drop is much better, a smaller one better", () => {
    expect(topic(input({ behaviours: [lick], notes: phases(2, 1) }), "lick")).toMatchObject({ change: "better", much: true, high: false, status: "ok" });
    const small = [...span(55, 28).map((d) => note(d, 2)), ...span(27, 0).map((d, i) => note(d, i % 2 ? 1 : 2))];
    expect(topic(input({ behaviours: [lick], notes: small }), "lick")).toMatchObject({ change: "better", much: false });
  });

  test("unchanged but strong is still worth watching", () => {
    expect(topic(input({ behaviours: [lick], notes: phases(2, 2) }), "lick")).toMatchObject({ change: "same", high: true, status: "watch" });
  });

  const trial = { id: "t", mode: "only", ingredients: ["duck"], start: ago(9), weeks: 8, status: "active", reintros: [], manualSlips: [], ignoredSlips: [] } as Trial;
  test("a running trial is compared with the time before it", () => {
    const i = input({ behaviours: [lick], trial, notes: [...span(37, 10).map((d) => note(d, 3)), ...span(9, 0).map((d) => note(d, 1))], entries: [...span(37, 10).map((d) => poop(d, 5)), ...span(9, 0).map((d) => poop(d, 3))] });
    expect(topic(i, "lick")).toMatchObject({ change: "better", againstBaseline: true, days: 10, after: { n: 10 } });
    expect(topic(i, "stool")).toMatchObject({ againstBaseline: true, looseBefore: 1, looseAfter: 0 });
  });

  const b = (change: BehaviourTopic["change"], status: BehaviourTopic["status"] = "ok") => ({ change, status }) as BehaviourTopic;
  test("one answer for all of them, without the ones that can't be compared yet", () => {
    expect(behaviourAnswer([])).toEqual({ answer: "none", status: "noData" });
    expect(behaviourAnswer([b(null, "noData")])).toEqual({ answer: "tooFew", status: "noData" });
    expect(behaviourAnswer([b("better"), b(null, "noData")])).toEqual({ answer: "better", status: "ok" });
    expect(behaviourAnswer([b("better"), b("same")])).toEqual({ answer: "partlyBetter", status: "ok" });
    expect(behaviourAnswer([b("better"), b("worse", "watch")])).toEqual({ answer: "partlyWorse", status: "watch" });
    expect(behaviourAnswer([b("worse", "watch")])).toEqual({ answer: "worse", status: "watch" });
    expect(behaviourAnswer([b("better"), b(null, "watch")])).toEqual({ answer: "partlyBetter", status: "watch" });
    expect(behaviourAnswer([b("same", "watch")])).toEqual({ answer: "same", status: "watch" });
  });
});

describe("stool", () => {
  test("firmness follows the share of loose days", () => {
    const days = (loose: number) => span(19, 0).map((d, i) => poop(d, i < loose ? 5 : 3));
    expect(topic(input({ entries: days(1) }), "stool")).toMatchObject({ firmness: "firm", status: "ok" });
    expect(topic(input({ entries: days(2) }), "stool")).toMatchObject({ firmness: "sometimes", status: "ok" });
    expect(topic(input({ entries: days(5) }), "stool")).toMatchObject({ firmness: "often", status: "watch" });
  });

  test("every warning sign gets a reason, the most serious one first", () => {
    const of = (...entries: Entry[]) => stoolWarningIn(input({ entries }));
    expect(of(poop(ago(3), 6))).toEqual({ reason: "veryLoose", count: 1, day: ago(3) });
    expect(of(poop(ago(3), 3, { stoolColor: "black" }))).toEqual({ reason: "black", count: 1, day: ago(3) });
    expect(of(poop(ago(3), undefined, { stoolColor: "red" }))).toEqual({ reason: "red", count: 1, day: ago(3) });
    expect(of(poop(ago(9), 3, { stoolFlags: ["worms"] }), poop(ago(4), 3, { stoolFlags: ["worms"] }), poop(ago(1), 7))).toEqual({ reason: "worms", count: 2, day: ago(4) });
    expect(of(entry("walk", ago(2), { poop: true, stoolFlags: ["blood"] }), poop(ago(1), 3, { stoolFlags: ["worms"] }))).toEqual({ reason: "blood", count: 1, day: ago(2) });
    expect(of(poop(ago(28), 7), poop(ago(2), 3))).toBeNull();
  });

  test("a warning without scored days claims no firmness", () => {
    expect(topic(input({ entries: [poop(ago(2), undefined, { stoolColor: "black" })] }), "stool")).toMatchObject({ status: "watch", firmness: null, warning: { reason: "black" } });
    expect(topic(input({ entries: [poop(ago(2), 7)] }), "stool")).toMatchObject({ status: "watch", firmness: null, warning: { reason: "veryLoose" } });
  });
});

describe("weight, food and walks", () => {
  test("weight keeps the kind of vet case", () => {
    const fast = [21, 14, 7, 0].map((n, i) => weigh(ago(n), 20 - i * 0.6));
    expect(topic(input({ entries: fast, goal: { direction: "lose", maxKg: 15 } }), "weight")).toMatchObject({ status: "watch", verdict: { vet: "fastLoss" } });
    const slow = [28, 21, 14, 7, 0].map((n, i) => weigh(ago(n), 20 - i * 0.27));
    expect(topic(input({ entries: slow }), "weight")).toMatchObject({ status: "watch", verdict: { vet: "unintendedLoss" } });
  });

  test("too many treats need watching, less than the calorie goal does not", () => {
    const foods = [food("kibble"), food("chew", { kind: "treat" })];
    const meals = (treat: number) => span(14, 1).flatMap((d) => [meal(d, [item("kibble", 500)]), meal(d, [item("chew", treat)], { mealKind: "treat" })]);
    expect(topic(input({ foods, entries: meals(100), kcalGoal: 600 }), "food")).toMatchObject({ treatsHigh: true, status: "watch" });
    expect(topic(input({ foods, entries: meals(20), marks: span(14, 1), kcalGoal: 900 }), "food")).toMatchObject({ treatsHigh: false, status: "ok", verdict: { vsGoal: "under" } });
  });

  test("food follows the weight, then the calorie goal", () => {
    const foods = [food("kibble")];
    const eats = (kcal: number, weights: number[], goal: TopicInput["goal"] = {}, kcalGoal?: number) =>
      topic(input({ foods, goal, kcalGoal, marks: span(28, 1), entries: [...span(28, 1).map((d) => meal(d, [item("kibble", kcal)])), ...weights.map((kg, i) => weigh(ago(7 * (weights.length - 1 - i)), kg))] }), "food");
    expect(eats(700, [], {}, 500)).toMatchObject({ status: "watch", verdict: { vsGoal: "over" } });
    expect(eats(500, [22, 22, 22, 22], { direction: "lose", maxKg: 20 }, 500)).toMatchObject({ status: "watch", verdict: { answer: "notLosing" } });
    expect(eats(700, [22, 21.8, 21.6, 21.4], { direction: "lose", maxKg: 20 }, 500)).toMatchObject({ status: "ok", verdict: { answer: "right" } });
    expect(eats(500, [19, 19, 19, 19], { direction: "lose", minKg: 18, maxKg: 20 }, 500)).toMatchObject({ status: "ok", verdict: { answer: "right" } });
  });

  test("the dog's own treat limit counts", () => {
    const foods = [food("kibble"), food("chew", { kind: "treat" })];
    const entries = span(14, 1).flatMap((d) => [meal(d, [item("kibble", 850)]), meal(d, [item("chew", 150)], { mealKind: "treat" })]);
    expect(topic(input({ foods, entries }), "food")).toMatchObject({ treatsHigh: true });
    expect(topic(input({ foods, entries, treatLimitPct: 20 }), "food")).toMatchObject({ treatsHigh: false, status: "ok" });
  });

  test("exactly the needed share of the walk goal is enough", () => {
    const walks = (now: number) => [...span(56, 29).map((d) => entry("walk", d, { durationMin: 90 })), ...span(25, 1).flatMap((d, i) => Array.from({ length: i < now ? 3 : 2 }, () => entry("walk", d, { durationMin: 10 })))];
    expect(topic(input({ entries: walks(10) }), "walking")).toMatchObject({ change: "worse", walks: { avg: 2.4 }, status: "ok" });
    expect(topic(input({ entries: walks(9) }), "walking")).toMatchObject({ status: "watch" });
  });

  test("fewer minutes only need watching when the walks fall short of the goal too", () => {
    const walks = (n: number) => [...span(56, 29).map((d) => entry("walk", d, { durationMin: 90 })), ...span(28, 1).flatMap((d) => Array.from({ length: n }, () => entry("walk", d, { durationMin: 60 / n })))];
    expect(topic(input({ entries: walks(1) }), "walking")).toMatchObject({ change: "worse", status: "watch" });
    expect(topic(input({ entries: walks(3) }), "walking")).toMatchObject({ change: "worse", status: "ok" });
  });
});

describe("training", () => {
  const tries = (...results: number[]): Try[] => results.map((result, i) => ({ at: at(ago(results.length - i)), result }));
  const of = (list: Try[]) => trainingTopic({ id: "sit", name: "Sit", tries: list }, TZ);
  const ten = (first: number) => Array.from({ length: 10 }, (_, i) => (i < first ? 2 : 1));

  test("compares ten tries with the ten before", () => {
    expect(of(tries(...ten(5), ...ten(7)))).toMatchObject({ change: "better", status: "ok", recent: { first: 7, n: 10 }, before: { first: 5, n: 10 } });
    expect(of(tries(...ten(5), ...ten(6)))).toMatchObject({ change: "same" });
    expect(of(tries(...ten(5), ...ten(3)))).toMatchObject({ change: "worse", status: "ok" });
  });

  test("does not compare before both tens are full", () => {
    expect(of(tries(...ten(5), 2, 2))).toMatchObject({ change: null, before: null, status: "ok", tries: 12 });
    expect(of(tries(...ten(5), ...ten(5).slice(1)))).toMatchObject({ before: null });
    expect(of(tries(2, 2))).toMatchObject({ change: null, status: "noData" });
    expect(of(tries(2, 2, 2))).toMatchObject({ status: "ok" });
  });

  test("the answer is honest about too few tries and about getting worse", () => {
    const [better, same, worse, few] = [of(tries(...ten(5), ...ten(9))), of(tries(...ten(5), ...ten(5))), of(tries(...ten(9), ...ten(5))), of(tries(2))];
    expect(trainingAnswer([few])).toEqual({ answer: "tooFew", status: "noData" });
    expect(trainingAnswer([better, same, few])).toEqual({ answer: "better", status: "ok" });
    expect(trainingAnswer([same])).toEqual({ answer: "same", status: "ok" });
    expect(trainingAnswer([worse, same])).toEqual({ answer: "worse", status: null });
    expect(trainingAnswer([worse, better])).toEqual({ answer: "mixed", status: null });
  });
});

describe("week by week", () => {
  test("blocks end today and don't overlap", () => {
    const list = blocks(TODAY, 12);
    expect(list).toHaveLength(12);
    expect(list.at(-1)).toEqual({ from: ago(6), to: TODAY });
    expect(list[10]).toEqual({ from: ago(13), to: ago(7) });
  });

  test("each kind has its own value, and nothing where nothing is known", () => {
    const i = input({
      notes: [note(ago(1), 1), note(ago(2), 3)],
      entries: [poop(ago(1), 5), poop(ago(2), 3), weigh(ago(8), 20), entry("walk", ago(1), { durationMin: 40 }), entry("walk", TODAY, { durationMin: 10 })],
      commands: [{ id: "sit", name: "Sit", tries: [{ at: at(ago(1)), result: 2 }, { at: at(ago(1)), result: 0 }] }],
    });
    const values = (kind: "behaviour" | "stool" | "weight" | "walking" | "training" | "food", id: string = kind) => weeksOf(i, { kind, id }, 2).map((w) => w.value);
    expect(values("behaviour", "lick")).toEqual([null, 2]);
    expect(values("stool")).toEqual([null, 0.5]);
    expect(values("weight")).toEqual([20, null]);
    expect(values("walking")).toEqual([null, 40]);
    expect(values("training", "sit")).toEqual([null, 0.5]);
    expect(values("food")).toEqual([null, null]);
  });
});

describe("around a change", () => {
  test("only changes that may show in the topic are marked", () => {
    const changes = (["food", "vet", "medStart", "trialStart"] as const).map((kind) => ({ kind, day: ago(10) }));
    const kinds = (kind: "stool" | "food" | "training", trials: { start: string }[] = [], from = ago(20)) => changesFor(kind, changes, trials, from, TODAY).map((c) => c.kind);
    expect(kinds("stool")).toEqual(["food", "vet", "medStart", "trialStart"]);
    expect(kinds("stool", [{ start: ago(10) }])).toEqual(["vet", "medStart", "trialStart"]);
    expect(kinds("food")).toEqual(["food", "medStart", "trialStart"]);
    expect(kinds("training")).toEqual([]);
    expect(kinds("stool", [], ago(9))).toEqual([]);
  });

  test("stool and weight are compared too", () => {
    const entries = [...span(20, 11).map((d) => poop(d, 5)), ...span(10, 0).map((d) => poop(d, 3)), weigh(ago(20), 22), weigh(ago(12), 22), weigh(ago(8), 20), weigh(ago(1), 20)];
    expect(aroundChange(input({ entries }), { kind: "stool", id: "stool" }, ago(10))).toEqual({ before: 1, after: 0, change: "better" });
    expect(aroundChange(input({ entries }), { kind: "weight", id: "weight" }, ago(10))).toEqual({ before: 22, after: 20, change: "down" });
  });

  test("compares equal windows of the topic", () => {
    const i = input({ notes: [...span(20, 11).map((d) => note(d, 2)), ...span(10, 0).map((d) => note(d, 1))] });
    expect(aroundChange(i, { kind: "behaviour", id: "lick" }, ago(10))).toEqual({ before: 2, after: 1, change: "better" });
    expect(aroundChange(i, { kind: "behaviour", id: "lick" }, ago(1))).toEqual({ change: null, unsure: false });
    expect(aroundChange(i, { kind: "training", id: "sit" }, ago(10))).toBeNull();
  });

  test("is unsure about less food when meals may be missing", () => {
    const foods = [food("kibble")];
    const entries = [...span(20, 11).map((d) => meal(d, [item("kibble", 900)])), ...span(10, 1).map((d) => meal(d, [item("kibble", 500)]))];
    expect(aroundChange(input({ foods, entries }), { kind: "food", id: "food" }, ago(10))).toEqual({ change: null, unsure: true });
    expect(aroundChange(input({ foods, entries, marks: span(20, 1) }), { kind: "food", id: "food" }, ago(10))).toMatchObject({ change: "down" });
  });
});

test("what needs watching comes first, the rest keeps its order", () => {
  expect(watchFirst(["a", "B", "c", "D"], (x) => x === x.toUpperCase())).toEqual(["B", "D", "a", "c"]);
  expect(overall([{ status: "ok" }, { status: "noData" }])).toBe("ok");
  expect(overall([{ status: "ok" }, { status: "watch" }])).toBe("watch");
});
