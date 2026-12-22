/**
 * A number typed into an optional field, with a decimal point or comma.
 * null when the field is empty, undefined when the text is not a number.
 */
export function parseOptionalNumber(text: string): number | null | undefined {
  const s = text.trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
