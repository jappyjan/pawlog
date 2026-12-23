import { startOfWeek } from "date-fns";
import i18n from "../i18n";
import type { Doc } from "../../convex/_generated/dataModel";
import { TRAINING_WINDOW } from "./analysis/thresholds";

export type TrainingLog = Doc<"trainingLogs">;
export type TrainingCommand = Doc<"trainingCommands">;
export type TrainingResult = TrainingLog["result"];

/** Commands most dogs learn first, offered when adding one. */
export const SUGGESTED_COMMANDS = ["sit", "down", "stay", "come", "heel", "leaveIt", "dropIt", "wait", "place", "paw"] as const;

/** Best first, as shown on the log buttons. */
export const RESULTS: TrainingResult[] = [2, 1, 0];

export const resultMeta: Record<TrainingResult, { emoji: string; dot: string; btn: string }> = {
  2: { emoji: "✅", dot: "bg-emerald-500", btn: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  1: { emoji: "🟡", dot: "bg-amber-400", btn: "bg-amber-400/15 text-amber-800 dark:text-amber-300" },
  0: { emoji: "❌", dot: "bg-red-500", btn: "bg-red-500/10 text-red-700 dark:text-red-300" },
};

/** Tries that make up the "current" reliability, and the window it is compared against. */
export const WINDOW = TRAINING_WINDOW;

/** 0–100: first-cue = full marks, with help = half, didn't = none. */
export function reliability(logs: TrainingLog[]): number | null {
  if (!logs.length) return null;
  return Math.round((logs.reduce((s, l) => s + l.result, 0) / (logs.length * 2)) * 100);
}

export type Level = "new" | "learning" | "progressing" | "solid";

export function levelOf(pct: number | null, tries: number): Level {
  if (pct === null || tries < 3) return "new";
  if (pct >= 85) return "solid";
  if (pct >= 60) return "progressing";
  return "learning";
}

export const levelClass: Record<Level, string> = {
  new: "bg-bg text-muted",
  learning: "bg-red-500/10 text-red-700 dark:text-red-300",
  progressing: "bg-amber-400/15 text-amber-800 dark:text-amber-300",
  solid: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
};

/** Stats for one command; `logs` must be this command's tries, oldest first. */
export function commandStats(logs: TrainingLog[]) {
  const recent = logs.slice(-WINDOW);
  const before = logs.slice(-WINDOW * 2, -WINDOW);
  const current = reliability(recent);
  // Only show a trend once both windows are reasonably filled.
  const previous = before.length >= 3 ? reliability(before) : null;
  return {
    tries: logs.length,
    recent,
    current,
    previous,
    level: levelOf(current, logs.length),
    lastAt: logs.at(-1)?.at ?? null,
  };
}

/** Reliability per calendar week (Monday start) for the last `weeks` weeks; null where nothing was logged. */
export function weekly(logs: TrainingLog[], weeks = 12, now = Date.now()) {
  const thisWeek = startOfWeek(now, { weekStartsOn: 1 }).getTime();
  const starts = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(thisWeek);
    d.setDate(d.getDate() - (weeks - 1 - i) * 7);
    return d.getTime();
  });
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? Infinity;
    const inWeek = logs.filter((l) => l.at >= start && l.at < end);
    return { week: start, pct: reliability(inWeek), tries: inWeek.length };
  });
}

export const resultLabel = (r: TrainingResult) => i18n.t(`training.result.r${r}`);
