import { IDEAL_STOOL, LOOSE_SCORE, WARNING_SCORE } from "./thresholds";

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

/** Things worth a vet's attention: very loose, black, red, blood or worms. */
export function stoolWarning(e: StoolLike): boolean {
  const s = stoolScoreOf(e);
  return (
    (s !== undefined && s >= WARNING_SCORE) ||
    e.stoolColor === "black" ||
    e.stoolColor === "red" ||
    !!e.stoolFlags?.some((f) => f === "blood" || f === "worms")
  );
}

export const isLooseScore = (s: number) => s >= LOOSE_SCORE;
export const isIdealScore = (s: number) => s >= IDEAL_STOOL[0] && s <= IDEAL_STOOL[1];
