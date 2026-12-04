/** Shared recharts styling, themed through the app's CSS colour tokens. */
export const tooltipStyle = {
  contentStyle: { background: "var(--color-card)", border: "1px solid var(--color-line)", borderRadius: 12, color: "var(--color-ink)", fontSize: 13 },
  labelStyle: { color: "var(--color-muted)" },
  cursor: { fill: "var(--color-line)", opacity: 0.5, stroke: "var(--color-line)" },
};

export const axis = { stroke: "var(--color-muted)", fontSize: 11, tickLine: false, axisLine: false };
