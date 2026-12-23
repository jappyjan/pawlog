import { expect, test } from "vitest";
import { spread, spreadCss } from "./spread";

test("marks with room stay on their day", () => {
  expect(spread([10, 60, 200], 20, 300)).toEqual([10, 60, 200]);
  expect(spread([], 20, 300)).toEqual([]);
});

test("marks on the same or a near day are pushed apart in order", () => {
  expect(spread([10, 10, 25], 20, 300)).toEqual([10, 30, 50]);
});

test("marks at the right edge stay inside", () => {
  expect(spread([100, 295, 298], 20, 300)).toEqual([100, 280, 300]);
});

test("the CSS form does the same", () => {
  expect(spreadCss([5, 6], 20)).toEqual(["min(5%, 100% - 20px)", "min(max(6%, 5% + 20px), 100% - 0px)"]);
});
