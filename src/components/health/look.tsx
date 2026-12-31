import { ClipboardCheck, Footprints, HeartPulse, Scale, Utensils, Wind } from "lucide-react";
import type { TopicFacts } from "../../lib/analysis/topics";
import { behaviourIcon, TINT, TrainingIcon, type Icon } from "../entry/icons";

/** The app shows 💩 for this; among the cards every topic has a drawn icon. */
const StoolIcon = (props: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 3c2.5 1 3.500 2.500 2.500 4.500h.5a2.750 2.750 0 0 1 1.800 4.900A3.750 3.750 0 0 1 17.500 20h-11a3.750 3.750 0 0 1 .7-7.600A2.750 2.750 0 0 1 9 7.500c2 0 3.500-1.500 3-4.500Z" />
    <path d="M9 12.500h6" />
  </svg>
);

const LOOK: Record<Exclude<TopicFacts["kind"], "behaviour">, { icon: Icon; tint: string }> = {
  stool: { icon: StoolIcon, tint: "bg-amber-700/15 text-amber-800 dark:text-amber-300" },
  weight: { icon: Scale, tint: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  food: { icon: Utensils, tint: "bg-orange-500/15 text-orange-700 dark:text-orange-300" },
  walking: { icon: Footprints, tint: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  training: { icon: TrainingIcon, tint: TINT.training },
  breathing: { icon: Wind, tint: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300" },
  pulse: { icon: HeartPulse, tint: "bg-pink-500/15 text-pink-700 dark:text-pink-300" },
  signs: { icon: ClipboardCheck, tint: "bg-lime-500/15 text-lime-700 dark:text-lime-300" },
};

export function TopicIcon({ topic }: { topic: TopicFacts }) {
  const { icon: Icon, tint } = topic.kind === "behaviour" ? { icon: behaviourIcon(topic.name), tint: TINT.behaviour } : LOOK[topic.kind];
  return <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${tint}`} aria-hidden><Icon className="size-4" /></span>;
}
