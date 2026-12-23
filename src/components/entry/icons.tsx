import { Brain, Ear, Eye, GraduationCap, Leaf, Moon, PawPrint, Plus, Wheat, type LucideIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

export type Icon = LucideIcon | ComponentType<{ className?: string }>;

/** Three claw marks, for scratching; Lucide has none. */
const Claw = (props: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M6 4c.6 6-.4 11-3 16" />
    <path d="M13 4c.6 6-.4 11-3 16" />
    <path d="M20 4c.6 6-.4 11-3 16" />
  </svg>
);

/** Behaviours are free text, so the icon is a guess from the name; an eye when nothing fits. */
export function behaviourIcon(name: string): Icon {
  const n = name.toLowerCase();
  if (/kratz|scratch/.test(n)) return Claw;
  if (/kopf|ohr|head|\bears?\b/.test(n)) return Ear;
  if (/gras|grass/.test(n)) return Leaf;
  if (/nacht|nächt|unruh|schlaf|night|restless|sleep/.test(n)) return Moon;
  if (/pfote|paw|leck|lick/.test(n)) return PawPrint;
  if (/angst|bell|stress|fear|bark/.test(n)) return Brain;
  return Eye;
}

export const TINT = {
  behaviour: "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300",
  training: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
  food: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  add: "border-2 border-dashed border-line text-muted",
} as const;

export { Eye as BehaviourIcon, GraduationCap as TrainingIcon, Plus as AddIcon, Wheat as FoodChangeIcon };

/** The app's tinted icon square, for things that are no event type. */
export function Badge({ icon: Icon, tint, large }: { icon: Icon; tint: string; large?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center ${large ? "size-12 rounded-2xl" : "size-10 rounded-xl"} ${tint}`} aria-hidden>
      <Icon className={large ? "size-6" : "size-5"} />
    </span>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => <h3 className="text-sm font-bold text-muted">{children}</h3>;
