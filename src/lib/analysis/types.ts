import type { Day } from "./dates";
import type { StoolLike } from "./stool";
import type { Vitals } from "./vitals";

export type Unit = "g" | "piece" | "cup" | "can" | "scoop";

export type Item = { foodId?: string; name: string; qty?: number; unit?: Unit; kcal?: number };

/** The parts of a logged event the analysis needs. */
export type Entry = StoolLike & {
  id: string;
  type: "walk" | "pee" | "poop" | "meal" | "weight" | "medication" | "vet" | "symptom" | "note" | "vitals";
  at: number;
  durationMin?: number;
  pee?: boolean;
  poop?: boolean;
  mealKind?: "meal" | "treat";
  mealName?: string;
  items?: Item[];
  kcal?: number;
  appetite?: "all" | "most" | "some" | "none";
  weightKg?: number;
  vitals?: Vitals;
  medicationId?: string;
  notes?: string;
};

export type BehaviourEntry = { behaviourId: string; at: number; severity: number };

export type FoodInfo = {
  id: string;
  name: string;
  kind: "dry" | "wet" | "raw" | "fresh" | "treat" | "supplement" | "other";
  unit: Unit;
  kcalPer?: number;
  /** undefined = not tagged (unknown); [] = explicitly none of these. */
  ingredients?: string[];
  deleted?: boolean;
  archived?: boolean;
};

export type Mark = { day: Day };
