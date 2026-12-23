/** The second step of the entry dialog for everything that is no event. */
import { useState } from "react";
import { useMutation } from "convex/react";
import { ChevronRight, NotebookPen, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { askSettingOf } from "../../../convex/asking";
import { useApp } from "../../lib/app";
import { severityLabel, SUGGESTED_BEHAVIOURS, type Behaviour, type BehaviourLog, type Severity } from "../../lib/behaviours";
import { onDay } from "../../lib/dayLog";
import { errorMessage, startOfLocalDay, whenLabel } from "../../lib/format";
import { resultLabel, resultMeta, SUGGESTED_COMMANDS, type TrainingCommand, type TrainingLog, type TrainingResult } from "../../lib/training";
import type { Tracked } from "../../lib/useTracked";
import { useLogger } from "../../lib/useLogger";
import { useStillHere } from "../../lib/useStillHere";
import { firstWhen, whenAt, whenProblem } from "../../lib/when";
import { useToast } from "../Toast";
import { WhenField } from "../WhenField";
import { Badge, TINT, TrainingIcon } from "./icons";
import { Dot, type Step } from "./Kinds";
import { ResultButtons, SeverityButtons } from "./RateButtons";

/** The commands in training, each with its last tries. */
export function CommandList({ tracked, onStep }: { tracked: Tracked; onStep: (s: Step) => void }) {
  const { t } = useTranslation();
  if (!tracked.loaded) return <p className="py-2 text-sm text-muted" role="status">{t("common.loading")}</p>;
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line">
        {tracked.trained.map((c) => {
          const last = tracked.triesOf(c._id).slice(-5);
          return (
            <li key={c._id}>
              <button type="button" className="flex w-full items-center gap-3 py-2.5 text-left" onClick={() => onStep({ to: "command", id: c._id })}>
                <Badge icon={TrainingIcon} tint={TINT.training} />
                <span className="min-w-0 flex-1">
                  <span className="block hyphens-auto break-words font-semibold leading-tight">{c.name}</span>
                  <span className="flex min-h-5 items-center gap-1 text-sm text-muted">
                    {last.length ? <>{last.map((l) => <Dot key={l._id} className={resultMeta[l.result].dot} />)}<span className="sr-only">{t("training.recentDots", { list: last.map((l) => resultLabel(l.result)).join(", ") })}</span></> : t("entry.neverYet")}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" />
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn-soft w-full" onClick={() => onStep({ to: "newCommand" })}>
        <Plus className="size-4" /> {t("training.new")}
      </button>
    </div>
  );
}

export function BehaviourStep({ behaviour, last, past, onDone }: { behaviour: Behaviour; last?: BehaviourLog; past?: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const logger = useLogger();
  const [when, setWhen] = useState(() => firstWhen(past));
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const here = useStillHere();
  const save = async (severity: Severity) => {
    const at = whenAt(when);
    const problem = whenProblem(at);
    if (problem) return toast({ text: t(problem), error: true });
    setBusy(true);
    const saved = await logger.behaviour(behaviour, severity, at, note ?? undefined);
    if (!here.current) return;
    if (saved) onDone();
    else setBusy(false);
  };
  return (
    <div className="space-y-5">
      <WhenField value={when} onChange={setWhen} />
      {note === null ? (
        <button type="button" className="btn-ghost -ml-2 text-sm text-muted" onClick={() => setNote("")}>
          <NotebookPen className="size-4" /> {t("log.addNote")}
        </button>
      ) : (
        <div>
          <label className="label" htmlFor="obs-note">{t("common.notes")}</label>
          <input id="obs-note" className="input" autoFocus maxLength={1000} value={note} placeholder={t("behaviours.entryNotesPh")} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      <div>
        <p className="label">{t("entry.howBad")}</p>
        <SeverityButtons big name={behaviour.name} disabled={busy} onPick={(s) => void save(s)} />
        {last && <p className="mt-3 text-sm text-muted">{t("entry.last", { severity: severityLabel(last.severity), when: whenLabel(last.at) })}</p>}
      </div>
    </div>
  );
}

/** Stays open, because tries come in a row; what was logged and Undo are shown right here. */
export function TrainingStep({ command, tries, past, onDone }: { command: TrainingCommand; tries: TrainingLog[]; past?: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const logger = useLogger();
  const [when, setWhen] = useState(() => firstWhen(past));
  // Only what was logged here can be undone here, never someone else's try.
  const [mine, setMine] = useState<Id<"trainingLogs">[]>([]);
  const today = startOfLocalDay();
  const chosen = past ? whenAt(when) : today;
  const day = Number.isFinite(chosen) ? startOfLocalDay(chosen) : null;
  const shown = day === null ? [] : onDay(tries, day);
  const count = shown.length;

  const log = async (result: TrainingResult) => {
    const at = past ? whenAt(when) : undefined;
    const problem = at !== undefined && whenProblem(at);
    if (problem) return toast({ text: t(problem), error: true });
    const id = await logger.training(command, result, at);
    if (id) setMine((ids) => [...ids, id]);
  };
  const undo = async (id: Id<"trainingLogs">) => {
    setMine((ids) => ids.filter((x) => x !== id));
    if (!(await logger.removeTry(id))) setMine((ids) => [...ids, id]);
  };
  return (
    <div className="space-y-5">
      {past && <WhenField value={when} onChange={setWhen} />}
      <p className="text-sm text-muted">{t("training.resultHint")}</p>
      <ResultButtons big name={command.name} onPick={(r) => void log(r)} />
      <div className="flex min-h-11 items-center gap-2" aria-live="polite">
        <span className="text-sm font-semibold">{day === today ? (count ? t("entry.triesToday", { count }) : t("entry.noTriesToday")) : count ? t("entry.triesThen", { count }) : t("entry.noTriesThen")}</span>
        <span className="flex flex-1 flex-wrap gap-1" aria-hidden>
          {shown.map((l) => (
            <span key={l._id} className={`pop size-2.5 rounded-full ${resultMeta[l.result].dot}`} />
          ))}
        </span>
        {mine.length > 0 && (
          <button type="button" className="btn-ghost px-2 py-1.5 text-sm text-muted" onClick={() => void undo(mine.at(-1)!)}>
            {t("common.undo")}
          </button>
        )}
      </div>
      <button type="button" className="btn-primary w-full py-3.5" onClick={onDone}>{t("entry.done")}</button>
    </div>
  );
}

/** Name it or tap a suggestion; it can be logged right after. */
export function NewStep({ what, existing, onCreated, onLeave }: { what: "behaviour" | "command"; existing: { _id: string; name: string; archived: boolean }[]; onCreated: (id: string) => void; onLeave: () => void }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const toast = useToast();
  const createBehaviour = useMutation(api.behaviours.create);
  const createCommand = useMutation(api.training.create);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const here = useStillHere();
  const have = new Set(existing.map((x) => x.name.trim().toLowerCase()));
  const archived = existing.filter((x) => x.archived).length;
  const ideas = (what === "behaviour" ? SUGGESTED_BEHAVIOURS.map((k) => t(`behaviours.suggest.${k}`)) : SUGGESTED_COMMANDS.map((k) => t(`training.suggest.${k}`))).filter((n) => !have.has(n.toLowerCase()));
  const create = async (n: string) => {
    const same = existing.find((x) => !x.archived && x.name.trim().toLowerCase() === n.toLowerCase());
    if (same) return onCreated(same._id);
    setBusy(true);
    try {
      const id = await (what === "behaviour" ? createBehaviour : createCommand)({ dogId: dog._id, name: n });
      if (here.current) onCreated(id);
    } catch (e) {
      toast({ text: errorMessage(e), error: true });
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      {what === "behaviour" && askSettingOf(dog).every !== 0 && <p className="text-sm text-muted">{t("ask.intro")}</p>}
      <div className="flex flex-wrap gap-2">
        {ideas.map((n) => (
          <button key={n} type="button" className="chip py-2" disabled={busy} onClick={() => void create(n)}>{n}</button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void create(name.trim());
        }}
      >
        <input id="new-name" maxLength={60} className="input min-w-0 flex-1" value={name} onChange={(e) => setName(e.target.value)} aria-label={t("common.name")} placeholder={t("entry.ownName")} />
        <button className="btn-primary" disabled={busy || !name.trim()}>{t("entry.next")}</button>
      </form>
      {archived > 0 && (
        <Link to={what === "behaviour" ? "/behaviours" : "/training"} onClick={onLeave} className="inline-block py-1 text-sm font-semibold text-brand-ink">
          {t(what === "behaviour" ? "behaviours.archived" : "training.archived", { count: archived })}
        </Link>
      )}
    </div>
  );
}
