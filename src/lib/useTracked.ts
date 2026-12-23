import { useMemo } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useApp } from "./app";
import type { BehaviourLog } from "./behaviours";
import type { TrainingLog } from "./training";

function group<T, K>(list: T[], key: (x: T) => K) {
  const out = new Map<K, T[]>();
  for (const x of list) {
    const g = out.get(key(x));
    if (g) g.push(x);
    else out.set(key(x), [x]);
  }
  return out;
}

/**
 * The dog's behaviours and commands with all their entries, oldest first. `loaded` is false until both are here.
 * With `since` only the entries from then on, and what logging another one shows: the last rating of
 * every behaviour and the last five tries of every command.
 */
export function useTracked(since?: number) {
  const { dog } = useApp();
  const b = useQuery(api.behaviours.list, { dogId: dog._id, since });
  const c = useQuery(api.training.list, { dogId: dog._id, since });
  return useMemo(() => {
    const byBehaviour = group<BehaviourLog, string>(b?.logs ?? [], (l) => l.behaviourId);
    const byCommand = group<TrainingLog, string>(c?.logs ?? [], (l) => l.commandId);
    const [behaviours, commands] = [b?.behaviours ?? [], c?.commands ?? []];
    return {
      loaded: !!b && !!c,
      /** Archived ones included; their entries stay in the log. */
      behaviours,
      commands,
      watched: behaviours.filter((x) => !x.archived),
      trained: commands.filter((x) => !x.archived),
      behaviourLogs: b?.logs ?? [],
      trainingLogs: c?.logs ?? [],
      ratingsOf: (id: string) => byBehaviour.get(id) ?? [],
      triesOf: (id: string) => byCommand.get(id) ?? [],
    };
  }, [b, c]);
}

export type Tracked = ReturnType<typeof useTracked>;
