import { useState } from "react";
import { useMutation } from "convex/react";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import type { BehaviourLog } from "../../lib/behaviours";
import { addedTryAt } from "../../lib/dayLog";
import { errorMessage, time, toLocalInput } from "../../lib/format";
import { resultLabel, resultMeta, type TrainingLog, type TrainingResult } from "../../lib/training";
import { useLogger } from "../../lib/useLogger";
import type { Tracked } from "../../lib/useTracked";
import { customWhen, whenAt } from "../../lib/when";
import { ResultButtons, SeverityButtons } from "../entry/RateButtons";
import { Sheet } from "../Sheet";
import { useToast } from "../Toast";
import { WhenField } from "../WhenField";
import type { LogEntry } from "./LogRows";

/** Corrects the ratings and tries of a log. Events have the `EntrySheet`. */
export function EditLogSheets({ entry, tracked, onClose }: { entry: LogEntry | null; tracked: Tracked; onClose: () => void }) {
  const rating = entry && "rating" in entry ? entry.rating : null;
  const name = tracked.behaviours.find((b) => b._id === rating?.behaviourId)?.name ?? "";
  const tries = entry && "tries" in entry ? entry.tries : [];
  return (
    <>
      <Sheet open={!!rating} onClose={onClose} title={name}>
        {rating && <EditRating key={rating._id} log={rating} name={name} onDone={onClose} />}
      </Sheet>
      <TriesSheet key={tries[0]?._id ?? "none"} tries={tries} tracked={tracked} onClose={onClose} />
    </>
  );
}

function EditRating({ log, name, onDone }: { log: BehaviourLog; name: string; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useMutation(api.behaviours.updateLog);
  const remove = useMutation(api.behaviours.removeLog);
  const [severity, setSeverity] = useState(log.severity);
  const [when, setWhen] = useState(() => customWhen(log.at));
  const [notes, setNotes] = useState(log.notes ?? "");
  const [busy, setBusy] = useState(false);
  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await what();
      toast({ text: done });
      onDone();
    } catch (e) {
      toast({ text: errorMessage(e), error: true });
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        // The field only knows minutes; an untouched time keeps its seconds.
        const at = when.mode === "custom" && when.value === toLocalInput(log.at) ? log.at : whenAt(when);
        if (!Number.isFinite(at)) return toast({ text: t("log.pickTime"), error: true });
        void run(() => update({ logId: log._id, severity, at, notes: notes.trim() || undefined }), t("common.saved"));
      }}
    >
      <SeverityButtons big name={name} value={severity} onPick={setSeverity} />
      <WhenField value={when} onChange={setWhen} />
      <div>
        <label className="label" htmlFor="edit-note">{t("common.notes")}</label>
        <input id="edit-note" className="input" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-danger" disabled={busy} aria-label={t("common.delete")} onClick={() => void run(() => remove({ logId: log._id }), t("common.deleted"))}>
          <Trash2 className="size-4" />
        </button>
        <button className="btn-primary flex-1 py-3.5" disabled={busy}>{t("common.save")}</button>
      </div>
    </form>
  );
}

/** The tries of one session. Closes with the last of them. */
function TriesSheet({ tries, tracked, onClose }: { tries: TrainingLog[]; tracked: Tracked; onClose: () => void }) {
  const { t } = useTranslation();
  const logger = useLogger();
  const [added, setAdded] = useState<string[]>([]);
  const ids = new Set<string>([...tries.map((x) => x._id), ...added]);
  const shown = tries.length ? tracked.triesOf(tries[0].commandId).filter((x) => ids.has(x._id)) : [];
  const command = tracked.commands.find((c) => c._id === tries[0]?.commandId);
  const add = async (result: TrainingResult) => {
    if (!command || !shown.length) return;
    const id = await logger.training(command, result, addedTryAt(shown.at(-1)!.at, Date.now()));
    if (id) setAdded((a) => [...a, id]);
  };
  return (
    <Sheet open={!!command && shown.length > 0} onClose={onClose} title={command?.name ?? ""}>
      <div className="space-y-4">
        <ul className="divide-y divide-line">
          {shown.map((x) => (
            <li key={x._id} className="flex items-center gap-3 py-1.5">
              <span className="text-xl" aria-hidden>{resultMeta[x.result].emoji}</span>
              <span className="flex-1 font-semibold">{resultLabel(x.result)}</span>
              <span className="text-sm tabular-nums text-muted">{time(x.at)}</span>
              <button type="button" className="btn-ghost size-10 p-0 text-muted" aria-label={`${t("common.delete")}: ${resultLabel(x.result)}, ${time(x.at)}`} onClick={() => void logger.removeTry(x._id)}>
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        {command && <ResultButtons name={command.name} onPick={(r) => void add(r)} />}
      </div>
    </Sheet>
  );
}
