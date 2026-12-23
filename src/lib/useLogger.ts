import { useMemo } from "react";
import { useMutation } from "convex/react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import { useToast } from "../components/Toast";
import { severityLabel, type Behaviour, type Severity } from "./behaviours";
import { errorMessage } from "./format";
import { resultLabel, type TrainingCommand, type TrainingResult } from "./training";

/** Logs behaviour ratings and training tries. A failure is told in a toast and answered with null. */
export function useLogger() {
  const toast = useToast();
  const { t } = useTranslation();
  const logBehaviour = useMutation(api.behaviours.log);
  const removeBehaviour = useMutation(api.behaviours.removeLog);
  const logTraining = useMutation(api.training.log);
  const removeTraining = useMutation(api.training.removeLog);

  return useMemo(() => {
    const save = async <T>(what: () => Promise<T>) => {
      try {
        const saved = await what();
        navigator.vibrate?.(15);
        return saved;
      } catch (e) {
        toast({ text: errorMessage(e), error: true });
        return null;
      }
    };
    const announce = (text: string, undo: () => Promise<unknown>) => toast({ text: `${text} ✓`, action: { label: t("common.undo"), run: () => void save(undo) } });
    const training = (c: Pick<TrainingCommand, "_id">, result: TrainingResult, at?: number) => save(() => logTraining({ commandId: c._id, result, at }));
    return {
      /** Says what was saved, with Undo. Close any sheet with it: nothing outside an open one can be tapped. */
      behaviour: async (b: Pick<Behaviour, "_id" | "name">, severity: Severity, at?: number, notes?: string) => {
        const logId = await save(() => logBehaviour({ behaviourId: b._id, severity, at, notes }));
        if (logId) announce(t("behaviours.logged", { name: b.name, severity: severityLabel(severity) }), () => removeBehaviour({ logId }));
        return !!logId;
      },
      /** Quiet, for where tries come in a row and are shown right there. */
      training,
      trainingWithUndo: async (c: Pick<TrainingCommand, "_id" | "name">, result: TrainingResult) => {
        const logId = await training(c, result);
        if (logId) announce(t("training.logged", { name: c.name, result: resultLabel(result) }), () => removeTraining({ logId }));
      },
      removeTry: (logId: Parameters<typeof removeTraining>[0]["logId"]) => save(async () => (await removeTraining({ logId }), true)),
    };
  }, [toast, t, logBehaviour, removeBehaviour, logTraining, removeTraining]);
}
