import { expect, test } from "vitest";
import { parseOptionalNumber } from "./number";

test("an optional number field tells empty from unreadable", () => {
  expect(parseOptionalNumber("18,5")).toBe(18.5);
  expect(parseOptionalNumber(" 900 ")).toBe(900);
  expect(parseOptionalNumber("")).toBeNull();
  expect(parseOptionalNumber("  ")).toBeNull();
  for (const text of ["abc", "18kg", "1,2,3", "Infinity"]) expect(parseOptionalNumber(text)).toBeUndefined();
});
