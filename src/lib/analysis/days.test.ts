import { describe, expect, test } from "vitest";
import { normalizeIngredients } from "../../../convex/ingredients";
import { addDays, dayOf, dayRange, diffDays, startOfDayIn, weekday } from "./dates";
import { indexFoods, itemKcal, mealCalories, resolveItem } from "./foods";
import { stoolScoreOf, stoolWarning } from "./stool";
import { at, build, entry, food, item, meal, note, TODAY, TZ } from "./testkit";
import { buckets } from "./buckets";

describe("calendar days", () => {
  test("day arithmetic crosses both DST changes without skipping or repeating a day", () => {
    for (const [from, to] of [["2026-03-28", "2026-03-30"], ["2026-10-24", "2026-10-26"]]) {
      const days = dayRange(from, to);
      expect(days).toHaveLength(3);
      expect(new Set(days).size).toBe(3);
      expect(addDays(from, 2)).toBe(to);
      expect(diffDays(from, to)).toBe(2);
      for (const d of days) {
        // The first and last minute of each day still belong to it.
        expect(dayOf(startOfDayIn(d, TZ), TZ)).toBe(d);
        expect(dayOf(startOfDayIn(addDays(d, 1), TZ) - 60_000, TZ)).toBe(d);
      }
    }
    expect(startOfDayIn("2026-03-30", TZ) - startOfDayIn("2026-03-29", TZ)).toBe(23 * 3_600_000);
    expect(startOfDayIn("2026-10-26", TZ) - startOfDayIn("2026-10-25", TZ)).toBe(25 * 3_600_000);
  });

  test("near midnight the household's timezone decides, not the device's", () => {
    const ts = Date.UTC(2026, 5, 1, 22, 30); // 00:30 in Berlin, 18:30 in New York
    expect(dayOf(ts, "Europe/Berlin")).toBe("2026-06-02");
    expect(dayOf(ts, "America/New_York")).toBe("2026-06-01");
    expect(dayOf(ts, "Pacific/Auckland")).toBe("2026-06-02");
    const days = build({ entries: [entry("walk", "2026-06-02", { at: ts, durationMin: 20 })] });
    expect([...days.keys()]).toEqual(["2026-06-02"]);
  });

  test("Monday starts the week", () => {
    expect(weekday("2026-06-01")).toBe(0);
    expect(weekday("2026-06-07")).toBe(6);
  });

  test("buckets widen for long ranges and cover every day once", () => {
    const b = buckets("2024-01-03", "2026-06-30", 60);
    expect(b.length).toBeLessThanOrEqual(61);
    expect(b.flatMap((x) => x.days)).toEqual(dayRange("2024-01-03", "2026-06-30"));
  });
});

describe("stool", () => {
  test("legacy quality maps to a score", () => {
    expect(stoolScoreOf({ poopQuality: "hard" })).toBe(1);
    expect(stoolScoreOf({ poopQuality: "diarrhea" })).toBe(7);
    expect(stoolWarning({ poopQuality: "diarrhea" })).toBe(true);
    expect(stoolWarning({ stoolFlags: ["blood"] })).toBe(true);
    expect(stoolWarning({ stoolFlags: ["mucus"], stoolScore: 2 })).toBe(false);
  });

  test("stools on walks count; an unscored poop is unknown for stool", () => {
    const days = build({
      entries: [
        entry("walk", TODAY, { poop: true, stoolScore: 6, durationMin: 30 }),
        entry("poop", TODAY, { poopQuality: "normal" }),
        entry("poop", addDays(TODAY, -1)),
      ],
    });
    const d = days.get(TODAY)!;
    expect(d.stool).toMatchObject({ sum: 8, n: 2, loose: true, ideal: 1 });
    expect(d.warnings).toBe(1);
    expect(days.get(addDays(TODAY, -1))!.stool).toBeUndefined();
  });
});

describe("meals and calories", () => {
  const kibble = food("kibble", { kcalPer: 400 });
  const foods = indexFoods([kibble, food("chew", { kind: "treat", unit: "piece", kcalPer: 50 }), food("oil", { kind: "supplement", kcalPer: undefined })]);

  test("missing item calories are derived when the unit matches, and nothing is written back", () => {
    const i = { foodId: "kibble", name: "kibble", qty: 50, unit: "g" as const };
    expect(itemKcal(i, kibble)).toBe(200);
    expect(itemKcal({ ...i, unit: "cup" }, kibble)).toBeUndefined();
    expect(i).not.toHaveProperty("kcal");
    const e = meal(TODAY, [i, item("kibble", 100)]);
    // The stored total (100) plus the derived 200.
    expect(mealCalories(e, foods)).toEqual({ total: 300, treats: 0, unknown: false });
  });

  test("treats are those logged as treats and foods of kind treat", () => {
    const e = meal(TODAY, [item("kibble", 300), { foodId: "chew", name: "chew", qty: 1, unit: "piece", kcal: 60 }]);
    expect(mealCalories(e, foods)).toEqual({ total: 360, treats: 60, unknown: false });
    expect(mealCalories(meal(TODAY, [item("kibble", 90)], { mealKind: "treat" }), foods).treats).toBe(90);
  });

  test("unknown calories are flagged, supplements are negligible, meals without items work", () => {
    expect(mealCalories(meal(TODAY, [{ name: "mystery" }]), foods).unknown).toBe(true);
    expect(mealCalories(meal(TODAY, [item("kibble"), { foodId: "oil", name: "oil" }]), foods).unknown).toBe(false);
    expect(mealCalories(entry("meal", TODAY, { kcal: 250 }), foods)).toEqual({ total: 250, treats: 0, unknown: false });
    expect(mealCalories(entry("meal", TODAY), foods).unknown).toBe(true);
  });

  test("a total without any item's calories is not counted twice, and an unknown item stays unknown", () => {
    const i = { foodId: "kibble", name: "kibble", qty: 50, unit: "g" as const };
    expect(mealCalories(entry("meal", TODAY, { items: [i, { name: "mystery" }], kcal: 250 }), foods)).toEqual({ total: 250, treats: 0, unknown: true });
    expect(mealCalories(entry("meal", TODAY, { items: [i], kcal: 250 }), foods)).toEqual({ total: 250, treats: 0, unknown: false });
  });

  test("free text resolves by exact name when unambiguous, deleted and archived foods included", () => {
    const index = indexFoods([
      food("a", { name: "Duck Mix", deleted: true }),
      food("b", { name: "Twin" }),
      food("c", { name: "twin", archived: true }),
      food("d", { name: "Old", deleted: true }),
      food("e", { name: "old" }),
    ]);
    expect(resolveItem({ name: "  duck mix " }, index)?.id).toBe("a");
    expect(resolveItem({ name: "Twin" }, index)).toBeUndefined();
    expect(resolveItem({ name: "old" }, index)?.id).toBe("e");
    expect(resolveItem({ name: "duck" }, index)).toBeUndefined();
    // A hard-deleted id falls back to the name.
    expect(resolveItem({ foodId: "gone", name: "Duck Mix" }, index)?.id).toBe("a");
  });

  test("tagging a food changes the analysis of meals logged before", () => {
    const entries = [meal(TODAY, [item("x")])];
    expect(build({ entries, foods: [food("x")] }).get(TODAY)!.food).toMatchObject({ known: false });
    const tagged = build({ entries, foods: [food("x", { ingredients: ["duck"] })] }).get(TODAY)!.food!;
    expect(tagged.known).toBe(true);
    expect([...tagged.ingredients]).toEqual(["duck"]);
  });

  test("an explicit 'none of these' is known; a refused meal is no exposure", () => {
    const days = build({
      entries: [meal(TODAY, [item("x")], { appetite: "none" })],
      foods: [food("x", { ingredients: ["duck"] })],
    });
    expect(days.get(TODAY)!.food).toMatchObject({ known: true, uneaten: true });
    expect(days.get(TODAY)!.food!.ingredients.size).toBe(0);
    expect(build({ entries: [meal(TODAY, [item("x")])], foods: [food("x", { ingredients: [] })] }).get(TODAY)!.food!.known).toBe(true);
  });
});

test("behaviour is the day's worst, and the future is ignored", () => {
  const days = build({
    behaviours: [note(TODAY, 0), note(TODAY, 3), note(addDays(TODAY, 1), 2)],
    entries: [entry("weight", addDays(TODAY, 2), { weightKg: 10, at: at(addDays(TODAY, 2)) })],
  });
  expect(days.get(TODAY)!.behaviour.get("lick")).toBe(3);
  expect([...days.keys()]).toEqual([TODAY]);
});

test("custom ingredient names are trimmed and deduplicated case-insensitively", () => {
  expect(normalizeIngredients(["  Camel ", "camel", "CHICKEN", "", "Elk  meat"], ["elk meat"])).toEqual(["Camel", "chicken", "elk meat"]);
});
