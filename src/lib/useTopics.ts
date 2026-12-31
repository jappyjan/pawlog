import { useMemo } from "react";
import { goalOf } from "../components/health/goal";
import { connections, suspectOf, trialProgress } from "./analysis/links";
import { topicsOf, type TopicInput } from "./analysis/topics";
import { useApp } from "./app";
import type { DogData } from "./useDogData";
import type { Tracked } from "./useTracked";

/** The health topics and what goes with them; null until the whole range has arrived, so nothing is judged too early. */
export function useTopics(data: DogData | null, tracked: Tracked) {
  const { dog } = useApp();
  const topics = useMemo(() => {
    if (!data || !tracked.loaded) return null;
    const input: TopicInput = {
      ...data,
      goal: goalOf(dog),
      kcalGoal: dog.kcalGoalPerDay,
      treatLimitPct: dog.treatLimitPct,
      walkGoal: dog.walkGoalPerDay,
      birthDate: dog.birthDate,
      behaviours: tracked.watched.map((b) => ({ id: b._id, name: b.name })),
      commands: tracked.trained.map((c) => ({ id: c._id, name: c.name, tries: tracked.triesOf(c._id) })),
    };
    return { input, topics: topicsOf(input) };
  }, [data, tracked, dog]);
  const treatLimitPct = dog.treatLimitPct;
  // Not again for every try of a command: this is the slow part.
  const links = useMemo(() => {
    if (!data) return null;
    const { links, compared } = connections({ ...data, treatLimitPct, behaviours: data.behaviours.filter((b) => !b.archived).map((b) => b._id) });
    return { links, compared, suspect: suspectOf(links), trial: data.trial ? trialProgress(data.trial, data.entries, data.foodIndex, data.timeZone, data.today) : null };
  }, [data, treatLimitPct]);
  return useMemo(() => (data && topics && links ? { data, ...topics, ...links } : null), [data, topics, links]);
}

export type Topics = NonNullable<ReturnType<typeof useTopics>>;
