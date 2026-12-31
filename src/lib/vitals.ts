/** Health checks as they are filled in and told. What they mean is decided in lib/analysis/vitals. */
import { RATE_LIMITS } from "../../convex/limits";
import i18n from "../i18n";
import { BODY_HEAVY, BODY_THIN } from "./analysis/thresholds";
import { findingsIn, RATES, SIGNS, type Finding, type Rate, type Sign, type SignNow, type Vitals } from "./analysis/vitals";
import { parseOptionalNumber } from "./number";

const t = i18n.t.bind(i18n);

/** The choices for every sign that has some; the figure is a number from 1 to 9. */
export const CHOICES = {
  gums: ["pink", "pale", "blue", "red", "yellow"],
  refill: ["fast", "slow"],
  skin: ["fast", "slow"],
  energy: ["normal", "low", "veryLow"],
  thirst: ["less", "normal", "more"],
} as const satisfies { [S in Exclude<Sign, "body">]: readonly NonNullable<Vitals[S]>[] };

export const GUM_COLORS: Record<(typeof CHOICES.gums)[number], string> = { pink: "#f09aa8", pale: "#f6ece9", blue: "#8798bd", red: "#a32f28", yellow: "#e2c04f" };

export const BODY_SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** What a score of the figure means. */
export const bodyLabel = (score: number) => t(`vitals.body.${score <= BODY_THIN ? "thin" : score < 6 ? "ideal" : score < BODY_HEAVY ? "aboveIdeal" : score < 8 ? "heavy" : "obese"}`);

export const signName = (sign: Sign) => t(`vitals.${sign}.short`);
export function signValue(sign: Sign, value: string | number): string {
  if (sign === "body") return t("vitals.body.of9", { score: value, label: bodyLabel(Number(value)) });
  // The value always comes from that sign's choices.
  return i18n.t(`vitals.${sign}.${value}` as "vitals.gums.pink");
}
export const findingText = (id: Finding["id"]) => t(`vitals.finding.${id}`);
/** What to do about a sign as it was last seen. After some days it may be long over, so that asks for another look. */
export const adviceText = ({ finding, stale }: SignNow) => (stale ? t("vitals.again") : finding && findingText(finding.id));

/** "Breathing 22/min · Gums pale · 3 signs fine" */
export function vitalsText(v: Vitals): string {
  const off = new Set(findingsIn(v).map((f) => f.sign));
  const signs = SIGNS.filter((s) => v[s] !== undefined);
  const fine = signs.filter((s) => s !== "body" && !off.has(s)).length;
  return [
    ...RATES.map((r) => v[r] !== undefined && t(`vitals.${r}.told`, { value: v[r] })),
    ...signs.filter((s) => s === "body" || off.has(s)).map((s) => t("vitals.told", { sign: signName(s), value: signValue(s, v[s]!) })),
    fine > 0 && t("vitals.fine", { count: fine }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/* ---------- The form ---------- */

/** Rates stay text while they are typed. */
export type VitalsDraft = Omit<Vitals, Rate> & Record<Rate, string>;

export const vitalsDraft = (v: Vitals = {}): VitalsDraft => ({ ...v, breathing: String(v.breathing ?? ""), pulse: String(v.pulse ?? "") });

/** A typed rate: null when empty, undefined when no resting dog has it. */
export function parseRate(rate: Rate, text: string): number | null | undefined {
  const n = parseOptionalNumber(text);
  if (n === null || n === undefined) return n;
  const { min, max } = RATE_LIMITS[rate];
  return n >= min && n <= max ? Math.round(n) : undefined;
}

/** What to save, or what is wrong: an impossible rate, or nothing filled in. */
export function vitalsOf(draft: VitalsDraft): { vitals: Vitals } | { problem: Rate | "empty" } {
  const vitals: Vitals = Object.fromEntries(SIGNS.flatMap((s) => (draft[s] === undefined ? [] : [[s, draft[s]]])));
  for (const rate of RATES) {
    const n = parseRate(rate, draft[rate]);
    if (n === undefined) return { problem: rate };
    if (n !== null) vitals[rate] = n;
  }
  return Object.keys(vitals).length ? { vitals } : { problem: "empty" };
}
