import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../components/Toast";
import { errorMessage } from "./format";

/** Runs a change from a plain button and says so when it failed. */
export function useRun() {
  const toast = useToast();
  return useCallback((run: () => Promise<unknown>) => void run().catch((e: unknown) => toast({ text: errorMessage(e), error: true })), [toast]);
}

/**
 * Saves a form: a toast and `onDone` when it worked, the error and the form left open when
 * not. A second tap while saving does nothing.
 */
export function useSave(onDone: () => void) {
  const toast = useToast();
  const { t } = useTranslation();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const save = async (run: () => Promise<unknown>, done: { text?: string; long?: boolean } = {}) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await run();
      toast({ text: done.text ?? t("common.saved"), long: done.long });
      onDone();
    } catch (e) {
      toast({ text: errorMessage(e), error: true });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { save, busy };
}
