import { expect, test, vi } from "vitest";
import { customWhen, pastAt, whenAt } from "./when";

// The real one needs a browser.
vi.mock("../i18n", () => ({ default: { t: (k: string) => k }, dateLocale: () => undefined }));

const now = new Date(2026, 11, 23, 14, 0).getTime();
const week = 7 * 86_400_000;

test("a time ahead becomes now, an earlier one stays", () => {
  expect(pastAt(customWhen(now + week), now)).toBe(now);
  expect(pastAt(customWhen(now - week), now)).toBe(whenAt(customWhen(now - week)));
});

test("an empty field stays unknown", () => {
  expect(pastAt({ mode: "custom", value: "" }, now)).toBeNaN();
});
