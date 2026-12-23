import { beforeAll, describe, expect, test, vi } from "vitest";
import { dayRange } from "./analysis/dates";
import { ago, build, entry, food, item, meal, note, TODAY, TZ, weigh } from "./analysis/testkit";
import { topicsOf, type TopicInput, type WeightTopic } from "./analysis/topics";
import type { Trial } from "./analysis/trial";
import type { BehaviourEntry, Entry, FoodInfo } from "./analysis/types";

let text: typeof import("./topicText");
beforeAll(async () => {
  vi.stubGlobal("document", { documentElement: { setAttribute: () => {} } });
  await (await import("../i18n")).default.changeLanguage("en");
  text = await import("./topicText");
});

const span = (from: number, to: number) => dayRange(ago(from), ago(to));
type Extra = Partial<Omit<TopicInput, "days" | "entries">> & { entries?: Entry[]; notes?: BehaviourEntry[]; foods?: FoodInfo[]; marks?: string[] };
function topic(id: string, { entries = [], notes = [], foods = [], marks = [], ...rest }: Extra) {
  const input = { days: build({ entries, behaviours: notes, foods, marks }), entries, from: ago(181), today: TODAY, timeZone: TZ, goal: {}, behaviours: [], commands: [], ...rest };
  return topicsOf(input).find((x) => x.id === id)!;
}
const say = (id: string, x: Extra) => {
  const about = topic(id, x);
  return { status: about.status, ...text.topicText(about, "Nori") };
};

describe("stool", () => {
  const scores = (before: number, now: (i: number) => number) => [...span(55, 28).map((d) => entry("poop", d, { stoolScore: before })), ...span(27, 0).map((d, i) => entry("poop", d, { stoolScore: now(i) }))];

  test("what is worth watching always comes with its reason", () => {
    expect(say("stool", { entries: scores(2, () => 4) })).toMatchObject({ status: "watch", verdict: "Mostly firm, but worse than before." });
    expect(say("stool", { entries: scores(3, () => 1) })).toMatchObject({ status: "watch", verdict: "Mostly firm, but worse than before." });
    expect(say("stool", { entries: scores(3, (i) => (i % 5 ? 3 : 5)) })).toMatchObject({ status: "watch", verdict: "Loose now and then, and worse than before." });
    expect(say("stool", { entries: scores(3, () => 3) })).toMatchObject({ status: "ok", verdict: "Mostly firm." });
  });

  test("a warning sign goes first, and nothing is claimed without scores", () => {
    expect(say("stool", { entries: [entry("poop", ago(2), { stoolFlags: ["blood"] })] }).verdict).toMatch(/^Blood once on .*\.$/);
    expect(say("stool", {}).verdict).toBe("Not enough scored days yet.");
  });

  test("days of a young trial are not called four weeks", () => {
    const trial = { id: "t", mode: "only", ingredients: ["duck"], start: ago(9), weeks: 8, status: "active", reintros: [], manualSlips: [], ignoredSlips: [] } as Trial;
    const entries = [...span(37, 10).map((d) => entry("poop", d, { stoolScore: 5 })), ...span(9, 0).map((d) => entry("poop", d, { stoolScore: 3 }))];
    expect(say("stool", { trial, entries }).basis).toBe("Loose on 0 of 10 scored days in the food trial, on 100% of days before it.");
  });
});

describe("weight", () => {
  const weights = (...kg: number[]) => kg.map((x, i) => weigh(ago(7 * (kg.length - 1 - i)), x));
  const ask = (direction: "lose" | "gain", kg: number[]) => {
    const about = topic("weight", { entries: weights(...kg), goal: { direction, minKg: 18, maxKg: 20 } }) as WeightTopic;
    return text.weightQuestion(about, direction, "Nori");
  };

  test("in the range nobody claims the dog is losing or gaining", () => {
    expect(ask("lose", [18.5, 18.6, 18.7, 18.8, 18.9])).toEqual({ q: "Is the weight right?", yes: "" });
    expect(ask("gain", [19.4, 19.3, 19.2, 19.1, 19])).toEqual({ q: "Is the weight right?", yes: "" });
    expect(ask("lose", [22, 21.8, 21.6, 21.4])).toEqual({ q: "Is Nori losing weight?", yes: "Yes. " });
    expect(ask("lose", [22, 22, 22, 22])).toEqual({ q: "Is Nori losing weight?", yes: "No. " });
  });

  test("just before the goal there is still something to go", () => {
    expect(say("weight", { entries: weights(20.31, 20.21, 20.11, 20.01), goal: { direction: "lose", maxKg: 20 } }).verdict).toMatch(/^50 g to go/);
  });

  test("without a goal it says that it can't tell", () => {
    expect(say("weight", { entries: weights(20, 20.2, 20.4, 20.6) }).verdict).toBe("Nori is slowly gaining. Set a goal to see whether it fits.");
  });
});

describe("food", () => {
  const foods = [food("kibble"), food("chew", { kind: "treat" })];
  const fed = (kcal: number, treats: number) => span(28, 1).flatMap((d) => [meal(d, [item("kibble", kcal)]), meal(d, [item("chew", treats)], { mealKind: "treat" })]);

  test("a case for the vet is not hidden by too many treats", () => {
    const losing = [20, 19.9, 19.8, 19.7].map((kg, i) => weigh(ago(21 - 7 * i), kg));
    const said = say("food", { foods, entries: [...fed(700, 300), ...losing], marks: span(28, 1), goal: { direction: "gain" }, kcalGoal: 600 });
    expect(said.verdict).toMatch(/vet/);
    expect(said.words).toMatch(/treats 30%/);
  });

  test("just over the treat limit does not read like the limit", () => {
    expect(say("food", { foods, entries: fed(897, 103) }).verdict).toBe("Too many treats: 10.3% of calories, 10% at most.");
  });
});

test("a new, severe behaviour says why it is worth watching", () => {
  expect(say("lick", { behaviours: [{ id: "lick", name: "Licking" }], notes: span(5, 0).map((d) => note(d, 3)) })).toMatchObject({ status: "watch", verdict: "Bad, but nothing to compare with yet." });
});
