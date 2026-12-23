/**
 * Moves marks to the right until none covers the one before it, then back from the right edge.
 * `xs` rise; the result keeps their order. Marks that already have room stay where they are.
 */
export function spread(xs: number[], gap: number, max: number): number[] {
  const out: number[] = [];
  for (const x of xs) out.push(Math.max(x, (out.at(-1) ?? -Infinity) + gap));
  return out.map((x, i) => Math.min(x, max - (xs.length - 1 - i) * gap));
}

/** The same as CSS `left` values, for a chart that is as wide as its card: percentages with a gap in pixels. */
export function spreadCss(percents: number[], gapPx: number): string[] {
  const out: string[] = [];
  for (const p of percents) out.push(out.length ? `max(${p}%, ${out.at(-1)} + ${gapPx}px)` : `${p}%`);
  return out.map((x, i) => `min(${x}, 100% - ${(percents.length - 1 - i) * gapPx}px)`);
}
