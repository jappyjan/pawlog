import { beforeAll, expect, test, vi } from "vitest";
import { ago, build, check, TODAY, TZ } from "./analysis/testkit";
import { topicsOf } from "./analysis/topics";
import type { Vitals } from "./analysis/vitals";

let lib: typeof import("./vitals");
let text: typeof import("./topicText");
beforeAll(async () => {
  vi.stubGlobal("document", { documentElement: { setAttribute: () => {} } });
  await (await import("../i18n")).default.changeLanguage("en");
  lib = await import("./vitals");
  text = await import("./topicText");
});

test("a check in one line: rates, what stands out, and how much is fine", () => {
  expect(lib.vitalsText({ breathing: 22, pulse: 84 })).toBe("Breathing 22/min · Pulse 84/min");
  expect(lib.vitalsText({ gums: "pale", skin: "fast", thirst: "normal", body: 5 })).toBe("Gums: Pale or white · Figure: 5 of 9, ideal · 2 signs fine");
});

test("the form gives back what it was opened with, and nothing that was cleared", () => {
  const saved: Vitals = { breathing: 22, gums: "pink", body: 5 };
  expect(lib.vitalsOf(lib.vitalsDraft(saved))).toEqual({ vitals: saved });
  expect(lib.vitalsOf({ ...lib.vitalsDraft(saved), gums: undefined, breathing: " " })).toEqual({ vitals: { body: 5 } });
  expect(lib.vitalsOf(lib.vitalsDraft())).toEqual({ problem: "empty" });
});

test("impossible rates are asked for again", () => {
  const typed = (breathing: string, pulse = "") => lib.vitalsOf({ ...lib.vitalsDraft(), breathing, pulse });
  expect(typed("21,6")).toEqual({ vitals: { breathing: 22 } });
  expect(typed("3")).toEqual({ problem: "breathing" });
  expect(typed("abc")).toEqual({ problem: "breathing" });
  expect(typed("20", "900")).toEqual({ problem: "pulse" });
});

const say = (vitals: Vitals, id: string, day = ago(1)) => {
  const entries = [check(day, vitals)];
  return text.topicText(topicsOf({ days: build({ entries }), entries, from: ago(181), today: TODAY, timeZone: TZ, goal: {}, behaviours: [], commands: [] }).find((x) => x.id === id)!, "Nori");
};

test("the topics name the limit they are held against", () => {
  expect(say({ breathing: 36 }, "breathing")).toMatchObject({ value: "36", words: "above 30", verdict: "Breathing is fast at rest. Count again while Nori sleeps; if it stays above 30, call the vet." });
  expect(say({ breathing: 20 }, "breathing")).toMatchObject({ words: "average 20", verdict: "Breathing is calm.", basis: "Average 20, from 1 day in 4 weeks. Up to 30 a minute is normal at rest." });
  expect(say({ pulse: 44 }, "pulse")).toMatchObject({ words: "below 50" });
  expect(say({ pulse: 80 }, "breathing")).toMatchObject({ value: "–", verdict: "Breathing has not been counted yet." });
  expect(say({ breathing: 20 }, "breathing", ago(60)).verdict).toBe("Breathing was last counted on 1 May.");
});

test("everything urgent is said, the rest is left to the list", () => {
  expect(say({ gums: "blue", energy: "veryLow", thirst: "more" }, "signs")).toMatchObject({ value: "0/3", verdict: "Blue or grey gums can mean too little oxygen. Call a vet now. A dog that hardly gets up needs a vet today." });
  expect(say({ gums: "pink", thirst: "more", energy: "low" }, "signs")).toMatchObject({ value: "1/3", verdict: "Quieter than usual. See the vet if it lasts longer than a day or two." });
});

test("days later it asks for another look instead of a call", () => {
  expect(say({ gums: "pale", energy: "low" }, "signs", ago(9)).verdict).toBe("Gums: Pale or white on 21 Jun. Not checked since. Please check again.");
  expect(say({ body: 8 }, "signs", ago(9)).verdict).toBe("Heavier than ideal. The goals for weight and food can help.");
});
