import { describe, expect, test } from "vitest";
import { dayRange, type Day } from "./dates";
import { indexFoods } from "./foods";
import { byOutcome, connections, linksFor, suspectOf, trialProgress } from "./links";
import { ago, build, entry, food, item, meal, note, TODAY, TZ } from "./testkit";
import type { Trial } from "./trial";

const calendar = dayRange(ago(181), TODAY);
/** Three stretches of different length, far enough apart for the skin to settle in between. */
const ON = [[25, 40], [80, 86], [130, 150]];
const on = (day: Day) => ON.some(([from, to]) => calendar.indexOf(day) >= from && calendar.indexOf(day) < to);
/** Up to two weeks later it still itches. */
const itchy = (day: Day) => ON.some(([from, to]) => calendar.indexOf(day) > from && calendar.indexOf(day) < to + 14);
const foods = [food("chickenKibble", { ingredients: ["chicken", "rice"] }), food("salmonKibble", { ingredients: ["salmon"] })];
const entries = calendar.map((d) => meal(d, [item(on(d) ? "chickenKibble" : "salmonKibble")]));

describe("connections", () => {
  const behaviours = calendar.map((d) => note(d, itchy(d) ? 3 : 0));
  const days = build({ entries, behaviours, foods });
  const { links, compared } = connections({ days, medicationDays: new Map(), today: TODAY, behaviours: ["lick"] });

  test("ingredients always eaten together share a row", () => {
    const worse = links.filter((l) => l.worse);
    expect(worse).toHaveLength(1);
    expect(worse[0].factors.map((f) => f.id).sort()).toEqual(["chicken", "rice"]);
    expect(compared).toEqual(["lick"]);
  });

  test("the suspect is an ingredient that goes with worse days", () => {
    expect(suspectOf(links)?.factors.map((f) => f.id)).toContain("chicken");
    expect(suspectOf(links.filter((l) => !l.worse))).toBeNull();
  });

  test("a medication is no suspect", () => {
    const meds = new Map([["pill", new Set(calendar.filter(on))]]);
    const { links } = connections({ days: build({ behaviours }), medicationDays: meds, today: TODAY, behaviours: ["lick"] });
    expect(links.some((l) => l.factor.kind === "medication" && l.worse)).toBe(true);
    expect(suspectOf(links)).toBeNull();
  });

  test("group by what they are about", () => {
    const poops = calendar.map((d) => entry("poop", d, { stoolScore: on(d) ? 5 : 3 }));
    const both = connections({ days: build({ entries: [...entries, ...poops], behaviours, foods }), medicationDays: new Map(), today: TODAY, behaviours: ["lick"] }).links;
    expect(byOutcome(both).map((g) => g.key).sort()).toEqual(["lick", "stool"]);
    expect(linksFor(both, "stool").every((l) => l.outcome.kind === "stool")).toBe(true);
    expect(linksFor(both, "lick").length).toBeGreaterThan(0);
  });

  test("differences too small to matter are no connection", () => {
    // Food alternates every 20 days while the itching changes daily.
    const alternating = calendar.map((d, i) => meal(d, [item(Math.floor(i / 20) % 2 ? "chickenKibble" : "salmonKibble")]));
    const days = build({ entries: alternating, behaviours: calendar.map((d, i) => note(d, i % 2 ? 1 : 0)), foods });
    expect(connections({ days, medicationDays: new Map(), today: TODAY, behaviours: ["lick"] })).toEqual({ links: [], compared: ["lick"] });
  });

  test("food given in a single stretch is too little to judge", () => {
    const once = calendar.map((d, i) => meal(d, [item(i < 90 ? "chickenKibble" : "salmonKibble")]));
    const days = build({ entries: once, behaviours: calendar.map((d, i) => note(d, i % 2 ? 1 : 0)), foods });
    expect(connections({ days, medicationDays: new Map(), today: TODAY, behaviours: ["lick"] })).toEqual({ links: [], compared: [] });
  });

  test("with next to no data nothing was compared", () => {
    expect(connections({ days: build({}), medicationDays: new Map(), today: TODAY, behaviours: ["lick"] })).toEqual({ links: [], compared: [] });
  });
});

test("a trial's progress counts slips that were not ruled out", () => {
  const trial: Trial = { id: "t", mode: "only", ingredients: ["salmon"], start: ago(13), weeks: 4, status: "active", reintros: [], manualSlips: [{ id: "m", day: ago(5), text: "found something" }], ignoredSlips: ["ruledOut"] } as unknown as Trial;
  const list = [meal(ago(3), [item("chickenKibble")]), { ...meal(ago(2), [item("chickenKibble")]), id: "ruledOut" }, meal(ago(1), [item("salmonKibble")])];
  expect(trialProgress(trial, list, indexFoods(foods), TZ, TODAY)).toEqual({ share: 0.5, step: { step: "trial", week: 2, weeks: 4 }, slips: 2 });
  const reintro = { ...trial, reintros: [{ id: "r", ingredients: ["chicken"], start: ago(1), weeks: 2 }] };
  expect(trialProgress(reintro, [], indexFoods(foods), TZ, TODAY)).toMatchObject({ share: 1, step: { step: "reintro" } });
});
