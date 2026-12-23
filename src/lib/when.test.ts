import { expect, test, vi } from "vitest";
import { customWhen, firstWhen, whenAt, whenProblem } from "./when";

// The real one needs a browser.
vi.mock("../i18n", () => ({ default: { t: (k: string) => k }, dateLocale: () => undefined }));

const now = new Date(2026, 11, 23, 14, 0).getTime();
const week = 7 * 86_400_000;

test("some minutes ago is counted from the moment of logging and is never ahead", () => {
  const before = Date.now();
  const at = whenAt({ mode: "ago", minutes: 15 });
  expect(at).toBeGreaterThanOrEqual(before - 15 * 60_000);
  expect(at).toBeLessThanOrEqual(Date.now() - 15 * 60_000);
  for (const w of [firstWhen(), firstWhen(true)]) expect(whenProblem(whenAt(w))).toBeNull();
  expect(firstWhen(true).mode).toBe("custom");
});

test("a time is refused when it is empty, ahead, or a mistyped year", () => {
  expect(whenProblem(whenAt(customWhen(now - week)), now)).toBeNull();
  expect(whenProblem(whenAt({ mode: "custom", value: "" }), now)).toBe("log.pickTime");
  expect(whenProblem(whenAt(customWhen(now + week)), now)).toBe("errors.server.futureDate");
  expect(whenProblem(whenAt({ mode: "custom", value: "0202-05-03T10:00" }), now)).toBe("errors.server.badDate");
});
