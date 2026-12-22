import { useId, useState } from "react";
import { useMutation } from "convex/react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Sheet } from "../Sheet";
import { IngredientPicker } from "../IngredientPicker";
import { WouldBreak } from "./WouldBreak";
import { useApp } from "../../lib/app";
import { EARLIEST_DAY, TRIAL_MAX_WEEKS } from "../../../convex/limits";
import { useDogData, useHouseholdDay } from "../../lib/useDogData";
import { useSave } from "../../lib/useSave";
import type { Day } from "../../lib/analysis/dates";
import type { Trial } from "../../lib/analysis/trial";
import { TRIAL_DEFAULT_WEEKS, REINTRO_DEFAULT_WEEKS } from "../../lib/analysis/thresholds";

export type StoredTrial = Trial & { id: string; note?: string; conclusion?: "cameBack" | "noChange" | "unclear"; endNote?: string };
export type TrialForm = "create" | "edit" | "reintro" | "finish" | "stop";

/** Every form of the trial: starting and editing it, reintroducing, ending it. */
export function TrialSheet({ form, trial, onClose }: { form: TrialForm | null; trial?: StoredTrial; onClose: () => void }) {
  const { t } = useTranslation();
  const title =
    form === "edit"
      ? t("trial.editTitle")
      : form === "reintro"
        ? t("trial.reintroduce")
        : form === "finish"
          ? t("trial.finishTitle")
          : form === "stop"
            ? t("trial.stopTitle")
            : t("trial.newTitle");
  return (
    <Sheet open={form !== null} onClose={onClose} title={title}>
      {(form === "create" || form === "edit") && <Settings trial={form === "edit" ? trial : undefined} onDone={onClose} />}
      {form === "reintro" && trial && <Reintroduce trial={trial} onDone={onClose} />}
      {(form === "finish" || form === "stop") && trial && <End trial={trial} status={form === "finish" ? "finished" : "stopped"} onDone={onClose} />}
    </Sheet>
  );
}

function Settings({ trial, onDone }: { trial?: StoredTrial; onDone: () => void }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const { today } = useHouseholdDay();
  const { save, busy } = useSave(onDone);
  const create = useMutation(api.trials.create);
  const update = useMutation(api.trials.update);
  const [mode, setMode] = useState(trial?.mode ?? "only");
  const [ingredients, setIngredients] = useState<string[] | undefined>(trial?.ingredients);
  const [start, setStart] = useState(trial?.start ?? today);
  const formId = useId();
  const startOk = start >= EARLIEST_DAY && start <= today;
  return (
    <div className="space-y-4">
      <form
        id={formId}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const fields = {
            mode,
            ingredients: ingredients ?? [],
            start,
            weeks: Number(fd.get("weeks")),
            note: String(fd.get("note") ?? ""),
          };
          void save(() => (trial ? update({ trialId: trial.id as Id<"trials">, ...fields }) : create({ dogId: dog._id, ...fields })));
        }}
      >
        <fieldset>
          <legend className="label">{t("trial.mode")}</legend>
          <div className="flex flex-wrap gap-2">
            {(["only", "avoid"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} className={`chip ${mode === m ? "chip-on" : ""}`} onClick={() => setMode(m)}>
                {t(`trial.${m}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <IngredientPicker value={ingredients} onChange={setIngredients} legend={t(mode === "only" ? "trial.ingredientsOnly" : "trial.ingredientsAvoid")} />
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="label" htmlFor="tr-start">{t("trial.startDate")}</label>
            <input id="tr-start" name="start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} min={EARLIEST_DAY} max={today} required />
          </div>
          <div className="min-w-0">
            <label className="label" htmlFor="tr-weeks">{t("trial.weeks")}</label>
            <input id="tr-weeks" name="weeks" type="number" min={1} max={TRIAL_MAX_WEEKS} step={1} className="input" defaultValue={trial?.weeks ?? TRIAL_DEFAULT_WEEKS} required />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="tr-note">{t("trial.note")}</label>
          <textarea id="tr-note" name="note" className="input" rows={2} maxLength={1000} defaultValue={trial?.note} placeholder={t("common.optional")} />
        </div>
      </form>
      {/* Outside the form: the sheets it opens have forms of their own. */}
      {!trial && mode === "only" && !!ingredients?.length && startOk && (
        <Preview ingredients={ingredients} start={start} onAllow={(more) => setIngredients([...new Set([...ingredients, ...more])])} />
      )}
      <p className="text-xs text-muted">{t("trial.vetHint")}</p>
      <button form={formId} className="btn-primary w-full" disabled={busy || !ingredients?.length}>{t("common.save")}</button>
    </div>
  );
}

/** What was already eaten since the start and would break the new trial. */
function Preview({ ingredients, start, onAllow }: { ingredients: string[]; start: Day; onAllow: (ingredients: string[]) => void }) {
  const { t } = useTranslation();
  const data = useDogData({ from: start });
  if (!data) return <p className="text-sm text-muted" role="status">{t("common.loading")}</p>;
  const trial: Trial = { mode: "only", ingredients, start, weeks: TRIAL_DEFAULT_WEEKS, status: "active", reintros: [], manualSlips: [], ignoredSlips: [] };
  return <WouldBreak className="rounded-xl bg-bg p-3" data={data} trial={trial} onAllow={onAllow} />;
}

function Reintroduce({ trial, onDone }: { trial: StoredTrial; onDone: () => void }) {
  const { t } = useTranslation();
  const { today } = useHouseholdDay();
  const { save, busy } = useSave(onDone);
  const add = useMutation(api.trials.addReintro);
  const [ingredients, setIngredients] = useState<string[] | undefined>();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void save(() => add({ trialId: trial.id as Id<"trials">, ingredients: ingredients ?? [], start: String(fd.get("start")), weeks: Number(fd.get("weeks")) }));
      }}
    >
      <IngredientPicker value={ingredients} onChange={setIngredients} legend={t("trial.reintroWhat")} />
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label className="label" htmlFor="re-start">{t("trial.reintroStart")}</label>
          <input id="re-start" name="start" type="date" className="input" defaultValue={today} min={trial.start} max={today} required />
        </div>
        <div className="min-w-0">
          <label className="label" htmlFor="re-weeks">{t("trial.reintroWeeks")}</label>
          <input id="re-weeks" name="weeks" type="number" min={1} max={TRIAL_MAX_WEEKS} step={1} className="input" defaultValue={REINTRO_DEFAULT_WEEKS} required />
        </div>
      </div>
      <p className="text-xs text-muted">{t("trial.vetHint")}</p>
      <button className="btn-primary w-full" disabled={busy || !ingredients?.length}>{t("common.save")}</button>
    </form>
  );
}

function End({ trial, status, onDone }: { trial: StoredTrial; status: "finished" | "stopped"; onDone: () => void }) {
  const { t } = useTranslation();
  const { today } = useHouseholdDay();
  const { save, busy } = useSave(onDone);
  const end = useMutation(api.trials.end);
  const [conclusion, setConclusion] = useState(trial.conclusion);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void save(() => end({ trialId: trial.id as Id<"trials">, status, endedOn: String(fd.get("endedOn")), conclusion, endNote: String(fd.get("note") ?? "") }));
      }}
    >
      <div>
        <label className="label" htmlFor="end-day">{t("trial.endedOn")}</label>
        <input id="end-day" name="endedOn" type="date" className="input" defaultValue={today} min={trial.start} max={today} required />
      </div>
      <fieldset>
        <legend className="label">{t("trial.conclusion")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["cameBack", "noChange", "unclear"] as const).map((c) => (
            <button key={c} type="button" aria-pressed={conclusion === c} className={`chip ${conclusion === c ? "chip-on" : ""}`} onClick={() => setConclusion(conclusion === c ? undefined : c)}>
              {t(`trial.${c}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="end-note">{t("trial.endNote")}</label>
        <textarea id="end-note" name="note" className="input" rows={2} maxLength={1000} defaultValue={trial.endNote} placeholder={t("common.optional")} />
      </div>
      <button className="btn-primary w-full" disabled={busy}>{t(status === "finished" ? "trial.finish" : "trial.stop")}</button>
    </form>
  );
}
