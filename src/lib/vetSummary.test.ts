import { beforeAll, expect, test, vi } from "vitest";
import type { Dog } from "./app";
import type { DogData } from "./useDogData";
import { indexFoods } from "./analysis/foods";
import { medicationPeriods, type MedInfo } from "./analysis/meds";
import { ago, at, build, check, entry, food, item, meal, TODAY, TZ, weigh } from "./analysis/testkit";
import type { Trial } from "./analysis/trial";
import type { Entry } from "./analysis/types";
import type { Section } from "./vetSummary";

let vetSummary: (dog: Dog, data: DogData, from: string, to: string) => Section[];
beforeAll(async () => {
  vi.stubGlobal("document", { documentElement: { setAttribute: () => {} } });
  const i18n = (await import("../i18n")).default;
  await i18n.changeLanguage("en");
  ({ vetSummary } = await import("./vetSummary"));
});

const dog = { name: "Test" } as Dog;
const foods = [food("roo", { ingredients: ["kangaroo"] }), food("beefy", { ingredients: ["beef"] })];
const trial = (extra: Partial<Trial> = {}) =>
  ({ id: "t", mode: "only", ingredients: ["kangaroo"], start: ago(30), weeks: 8, status: "active", reintros: [], manualSlips: [], ignoredSlips: [], ...extra }) as Trial & { id: string };

function lines(p: { entries?: Entry[]; trials?: Trial[]; meds?: MedInfo[]; from?: string }, title: string) {
  const entries = p.entries ?? [];
  const meds = p.meds ?? [];
  const data = {
    today: TODAY, timeZone: TZ, entries, days: build({ entries, foods }), foods, foodIndex: indexFoods(foods), behaviours: [],
    medications: meds, periods: medicationPeriods(meds, entries, TZ, TODAY), trials: p.trials ?? [],
  } as unknown as DogData;
  return vetSummary(dog, data, p.from ?? ago(90), TODAY).filter((s) => s.title === title).flatMap((s) => s.lines);
}

test("trials: slips, meals nobody could check, and no conclusion while running", () => {
  const entries = [meal(ago(5), [item("beefy")]), meal(ago(4), [{ name: "Scraps" }]), meal(ago(3), [item("roo")])];
  const conclusion = { conclusion: "noChange" } as Partial<Trial>;
  const running = lines({ entries, trials: [trial(conclusion)] }, "Food trial");
  expect(running).toContain("1 slip");
  expect(running).toContain("Couldn't check: 1 meal");
  expect(running.join()).not.toContain("conclusion");
  const past = [0, 1, 2].map((i) => trial({ ...conclusion, status: "finished", start: ago(80 - i * 10), endedOn: ago(75 - i * 10) }));
  const three = lines({ trials: past }, "Food trial");
  expect(three.filter((l) => l.includes("conclusion"))).toHaveLength(2);
  expect(three.at(-1)).toBe("and 1 more trial in this period");
});

test("medications give the year, and say when a date is approximate", () => {
  const med = { id: "m", name: "Tablet", active: false, startedOn: "2024-02-01", createdAt: at("2024-02-01") };
  const dose = entry("medication", ago(10), { medicationId: "m" });
  expect(lines({ meds: [med], entries: [dose] }, "Medications")).toEqual(["Tablet: 1 Feb 2024 – 20 Jun 2026 (end approximate)"]);
});

test("old stool entries say why they are a warning sign; weights show first and last", () => {
  const entries = [entry("poop", ago(2), { poopQuality: "diarrhea" }), weigh(ago(60), 21), weigh(ago(1), 20)];
  expect(lines({ entries }, "Stool").at(-1)).toBe("Warning signs: 28 Jun (score 7)");
  expect(lines({ entries }, "Weight")[0]).toBe("21.0 kg → 20.0 kg (2 weigh-in days)");
});

test("health checks: rates with their range, and only what was looked at is called fine", () => {
  const entries = [check(ago(9), { breathing: 18, gums: "pink" }), check(ago(2), { breathing: 24, skin: "fast", body: 5 })];
  expect(lines({ entries }, "Health checks at home")).toEqual(["Breathing at rest: average 21/min (18–24) on 2 days", "Body condition: 5 of 9, ideal (28 Jun)", "Nothing stood out in 2 checks of: Gums, Skin fold"]);
  expect(lines({ entries: [...entries, check(ago(1), { gums: "pale", thirst: "more" })] }, "Health checks at home").at(-1)).toBe("Warning signs: 29 Jun (Gums: Pale or white, Drinking: More)");
  expect(lines({ entries: [weigh(ago(1), 20)] }, "Health checks at home")).toEqual([]);
});

test("days of another year carry it", () => {
  const entries = [entry("vet", "2025-11-03", { notes: "check-up" }), entry("vet", ago(1))];
  expect(lines({ entries, from: "2025-07-01" }, "Symptoms and vet visits")).toEqual(["29 Jun Vet visit", "3 Nov 2025 Vet visit: check-up"]);
});
