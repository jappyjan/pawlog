import i18n from "../i18n";
import { INGREDIENTS, type BuiltinIngredient } from "../../convex/ingredients";
import { fmt } from "./format";
import { dayToDate, type Day } from "./analysis/dates";

const t = i18n.t.bind(i18n);

const isBuiltin = (id: string): id is BuiltinIngredient => (INGREDIENTS as readonly string[]).includes(id);

/** Built-in ingredients are translated; custom ones are shown as typed. */
export const ingredientLabel = (id: string) => (isBuiltin(id) ? t(`ingredient.${id}`) : id);
export const ingredientList = (ids: string[]) => ids.map(ingredientLabel).join(", ");

/** A number in the current language's format. */
export const num = (n: number, digits = 0) => n.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const percent = (share: number) => `${num(share * 100)}%`;
export const signed = (n: number, digits = 0) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${num(Math.abs(n), digits)}`;

export const dayShort = (day: Day) => fmt(dayToDate(day), t("fmt.dayShort"));
export const dayLong = (day: Day) => fmt(dayToDate(day), t("fmt.dayLong"));
export const dayFull = (day: Day) => fmt(dayToDate(day), t("fmt.dayFull"));
