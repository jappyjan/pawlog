import { expect, test } from "vitest";
import { covers, loadPlan } from "./loadPlan";

const TODAY = "2026-06-30";

test("loads the range, the weeks before it for food switches, and a day either side for timezones", () => {
  expect(loadPlan({ from: "2026-04-01", to: TODAY }).months).toEqual(["2026-03", "2026-04", "2026-05", "2026-06", "2026-07"]);
  expect(loadPlan({ from: "2026-05-15", to: "2026-05-20" }).months).toEqual(["2026-04", "2026-05"]);
});

test("a long trial adds its baseline's months, not everything since", () => {
  const p = loadPlan({ from: "2026-01-01", to: TODAY }, { from: "2025-02-10", to: "2025-03-09" });
  expect(p.months).toEqual(["2025-02", "2025-03", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"]);
  expect(["2025-02-09", "2025-02-10", "2025-03-09", "2025-03-10", "2025-12-31", "2026-01-01", TODAY].map((d) => covers(p, d))).toEqual([false, true, true, false, false, true, true]);
});

test("a baseline that reaches into the range or lies in it", () => {
  const p = loadPlan({ from: "2026-01-01", to: TODAY }, { from: "2025-12-20", to: "2026-01-16" });
  expect(covers(p, "2025-12-20") && covers(p, "2025-12-31") && covers(p, "2026-01-01")).toBe(true);
  expect(loadPlan({ from: "2026-01-01", to: TODAY }, { from: "2026-02-01", to: "2026-02-28" }).extra).toBeNull();
});

test("a mistyped year does not load centuries", () => {
  expect(loadPlan({ from: "0202-05-03", to: TODAY })).toMatchObject({ from: "2000-01-01" });
  expect(loadPlan({ from: "2026-01-01", to: TODAY }, { from: "1999-12-08", to: "2000-01-04" }).extra).toEqual({ from: "2000-01-01", to: "2000-01-04" });
  expect(loadPlan({ from: "2026-01-01", to: TODAY }, { from: "1999-12-04", to: "1999-12-31" }).extra).toBeNull();
});
