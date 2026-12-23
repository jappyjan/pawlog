import { LOOSE_SCORE, WARNING_SCORE } from "./thresholds";

export type StoolLike = {
  stoolScore?: number;
  stoolColor?: string;
  stoolFlags?: string[];
  poopQuality?: "hard" | "normal" | "soft" | "diarrhea";
};

const LEGACY_QUALITY = { hard: 1, normal: 2, soft: 4, diarrhea: 7 } as const;

/** Score for an event, falling back to the old 4-step quality field. */
export function stoolScoreOf(e: StoolLike): number | undefined {
  return e.stoolScore ?? (e.poopQuality ? LEGACY_QUALITY[e.poopQuality] : undefined);
}

export type StoolReason = "blood" | "worms" | "black" | "red" | "veryLoose";
/** Things worth a vet's attention, the most serious one first. */
const WARNINGS: { reason: StoolReason; test: (e: StoolLike) => boolean }[] = [
  { reason: "blood", test: (e) => !!e.stoolFlags?.includes("blood") },
  { reason: "worms", test: (e) => !!e.stoolFlags?.includes("worms") },
  { reason: "black", test: (e) => e.stoolColor === "black" },
  { reason: "red", test: (e) => e.stoolColor === "red" },
  { reason: "veryLoose", test: (e) => (stoolScoreOf(e) ?? 0) >= WARNING_SCORE },
];
export const stoolWarning = (e: StoolLike) => WARNINGS.some((w) => w.test(e));

/** The most serious warning sign in a list, and the entries that show it. */
export function worstWarning<T extends StoolLike>(list: T[]): { reason: StoolReason; hits: T[] } | null {
  for (const { reason, test } of WARNINGS) {
    const hits = list.filter(test);
    if (hits.length) return { reason, hits };
  }
  return null;
}

export const isLooseScore = (s: number) => s >= LOOSE_SCORE;
