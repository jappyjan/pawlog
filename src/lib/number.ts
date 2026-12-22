/**
 * A number typed into an optional field, with a decimal point or comma.
 * null when the field is empty, undefined when the text is not a number.
 * With `whole`, a point or comma before three digits separates thousands ("1,000").
 */
export function parseOptionalNumber(text: string, { whole = false } = {}): number | null | undefined {
  let s = text.trim();
  if (whole && /^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  if (s === "") return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}
