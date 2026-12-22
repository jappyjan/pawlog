import { expect, test } from "vitest";
import { parseOptionalNumber } from "./number";

test("an optional number field tells empty from unreadable", () => {
  expect(parseOptionalNumber("18,5")).toBe(18.5);
  expect(parseOptionalNumber(" 900 ")).toBe(900);
  expect(parseOptionalNumber("")).toBeNull();
  expect(parseOptionalNumber("  ")).toBeNull();
  for (const text of ["abc", "18kg", "1,2,3", "Infinity"]) expect(parseOptionalNumber(text)).toBeUndefined();
});

test("a whole-number field reads thousands separators", () => {
  expect(parseOptionalNumber("1,000", { whole: true })).toBe(1000);
  expect(parseOptionalNumber("1.250", { whole: true })).toBe(1250);
  expect(parseOptionalNumber("900", { whole: true })).toBe(900);
  expect(parseOptionalNumber("18,5")).toBe(18.5);
});
