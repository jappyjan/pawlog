import { useState } from "react";
import { useMutation } from "convex/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useApp } from "../lib/app";
import { useDogData, useHouseholdDay, useTrials, type DogData } from "../lib/useDogData";
import { useRun, useSave } from "../lib/useSave";
import { Sheet } from "../components/Sheet";
import { TrialSheet, type StoredTrial, type TrialForm } from "../components/trial/TrialSheet";
import { WouldBreak } from "../components/trial/WouldBreak";
import { TrialSteps } from "../components/trial/TrialSteps";
import { TrialChart } from "../components/trial/TrialChart";
import { PageHeader } from "../components/PageHeader";
import { addDays, type Day } from "../lib/analysis/dates";
import { reintroSpans, trialEnd, trialSlips } from "../lib/analysis/trial";
import { trialComparison, type TrialMetric } from "../lib/analysis/trialCompare";
import { compareBehaviour, compareStool, type Comparison, type StoolComparison } from "../lib/analysis/compare";
import { BASELINE_DAYS, MIN_DAYS_SIDE } from "../lib/analysis/thresholds";
import { dayFull, ingredientList, num, percent } from "../lib/labels";

/** Slips and unchecked meals listed before "show all". */
const LISTED = 50;

export function TrialPage() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const trials = useTrials();
  const start = trials?.find((x) => x.status === "active")?.start;
  const { today } = useHouseholdDay();
  // The whole trial and its baseline, however long it runs.
  const from = [addDays(today, -181), ...(start ? [addDays(start, -BASELINE_DAYS)] : [])].sort()[0];
  const data = useDogData({ from });
  const allow = useMutation(api.trials.allow);
  const run = useRun();
  const [form, setForm] = useState<TrialForm | null>(null);
  const trial = data?.trial;
  const past = data?.trials.filter((x) => x.status !== "active") ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title={t("trial.title")} back="/health" />
      {!data && <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>}
      {data && !trial && (
        <section className="card space-y-2 p-4">
          {past.length === 0 && <p className="font-semibold">{t("trial.none")}</p>}
          <p className="text-sm">{t("trial.intro", { name: dog.name })}</p>
          <p className="text-sm text-muted">{t("trial.vetHint")}</p>
          <button type="button" className="btn-primary w-full" onClick={() => setForm("create")}>
            <Plus className="size-4" /> {t("trial.start")}
          </button>
        </section>
      )}
      {data && trial && (
        <>
          <section className="card p-4">
            <Rule trial={trial} />
            <TrialSteps trial={trial} today={data.today} />
            {trial.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{trial.note}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="chip" onClick={() => setForm("edit")}>
                <Pencil className="size-3.5" aria-hidden /> {t("common.edit")}
              </button>
              <button type="button" className="chip" onClick={() => setForm("reintro")}>
                <Plus className="size-3.5" aria-hidden /> {t("trial.reintroduce")}
              </button>
              <button type="button" className="chip" onClick={() => setForm("finish")}>{t("trial.finish")}</button>
              <button type="button" className="chip" onClick={() => setForm("stop")}>{t("trial.stop")}</button>
              <Delete trial={trial} />
            </div>
            <p className="mt-2 text-xs text-muted">{t("trial.vetHint")}</p>
          </section>
          {trial.mode === "only" && (
            <WouldBreak className="card p-4" data={data} trial={trial} onAllow={(ingredients) => run(() => allow({ trialId: trial.id as Id<"trials">, ingredients }))} />
          )}
          <section className="card p-4">
            <Comparisons data={data} trial={trial} />
          </section>
          <section className="card p-4">
            <Slips data={data} trial={trial} />
          </section>
        </>
      )}
      {data && past.length > 0 && <Past data={data} trials={past} />}
      <TrialSheet form={form} trial={trial} onClose={() => setForm(null)} />
    </div>
  );
}

function Rule({ trial }: { trial: StoredTrial }) {
  const { t } = useTranslation();
  return (
    <>
      <h2 className="break-words font-bold">{t(trial.mode === "only" ? "trial.onlyList" : "trial.avoidList", { list: ingredientList(trial.ingredients) })}</h2>
      <p className="text-sm text-muted">{t("trial.since", { date: dayFull(trial.start) })}</p>
    </>
  );
}

function Delete({ trial }: { trial: StoredTrial }) {
  const { t } = useTranslation();
  const remove = useMutation(api.trials.remove);
  const run = useRun();
  return (
    <button
      type="button"
      className="chip text-red-600 dark:text-red-400"
      onClick={() => {
        if (confirm(t("trial.deleteConfirm"))) run(() => remove({ trialId: trial.id as Id<"trials"> }));
      }}
    >
      <Trash2 className="size-3.5" aria-hidden /> {t("trial.delete")}
    </button>
  );
}

/** Both sides of a comparison, each with its number of days. */
function Sides({ result, stool }: { result: Comparison | StoolComparison; stool: boolean }) {
  const { t } = useTranslation();
  const loose = result as StoolComparison;
  return (
    <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
      {(["before", "after"] as const).map((side) => {
        const s = result[side];
        const share = side === "before" ? loose.looseBefore : loose.looseAfter;
        return (
          <div key={side} className="min-w-0 rounded-lg bg-bg px-2 py-1.5">
            <dt className="text-xs text-muted">{t(`compare.${side}`)}</dt>
            <dd className="break-words font-semibold tabular-nums">
              {s.avg === null ? "–" : stool ? t("patterns.score", { avg: num(s.avg, 1), loose: percent(share ?? 0) }) : t("patterns.ofThree", { avg: num(s.avg, 1) })}
            </dd>
            <dd className="text-xs text-muted">{t("compare.days", { count: s.n })}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function ChangeLabel({ change }: { change: Comparison["change"] }) {
  const { t } = useTranslation();
  return <span className="text-xs font-semibold text-muted">{change ? t(`compare.${change}`) : t("compare.tooFew")}</span>;
}

function Comparisons({ data, trial }: { data: DogData; trial: StoredTrial }) {
  const { t } = useTranslation();
  const behaviours = data.behaviours.filter((b) => !b.archived);
  const metrics: { metric: TrialMetric; name: string }[] = [
    ...behaviours.map((b) => ({ metric: { kind: "behaviour" as const, id: b._id as string }, name: b.name })),
    { metric: { kind: "stool" }, name: t("factor.stool") },
  ];
  const reintros = trial.reintros;
  return (
    <>
      <h2 className="font-bold">{t("trial.compareTitle")}</h2>
      {behaviours.length === 0 && <p className="text-sm text-muted">{t("trial.nothingTracked")}</p>}
      <ul className="divide-y divide-line">
        {metrics.map(({ metric, name }) => {
          const c = trialComparison(data.days, trial, metric, data.today);
          return (
            <li key={metric.kind === "stool" ? "stool" : metric.id} className="py-3">
              <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="min-w-0 break-words font-semibold">{name}</span>
                {c.result && <ChangeLabel change={c.result.change} />}
              </p>
              <p className="text-xs text-muted">
                {c.basis === "baseline" ? t("trial.baseline") : c.basis === "substitute" ? t("trial.substitute") : `${t("trial.noBaseline")} ${t("trial.notYet")}`}
              </p>
              {c.result && <Sides result={c.result} stool={metric.kind === "stool"} />}
              <TrialChart data={data} trial={trial} metric={metric} />
            </li>
          );
        })}
      </ul>

      {reintros.map((r) => {
        const spans = reintroSpans(trial, r, data.today);
        return (
          <div key={r.id} className="border-t border-line pt-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="min-w-0 break-words text-sm font-bold">
                {t("trial.reintroCompare", { what: ingredientList(r.ingredients) })} · {t("trial.since", { date: dayFull(r.start) })}
              </h3>
              {trial.status === "active" && <RemoveReintro trial={trial} id={r.id} />}
            </div>
            {metrics.map(({ metric, name }) => {
              const result = metric.kind === "stool" ? compareStool(data.days, spans.before, spans.after) : compareBehaviour(data.days, metric.id, spans.before, spans.after);
              const few = result.before.n < MIN_DAYS_SIDE || result.after.n < MIN_DAYS_SIDE;
              return (
                <div key={metric.kind === "stool" ? "stool" : metric.id} className="py-2">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                    <span className="min-w-0 break-words">{name}</span>
                    <ChangeLabel change={few ? null : result.change} />
                  </p>
                  <Sides result={result} stool={metric.kind === "stool"} />
                </div>
              );
            })}
          </div>
        );
      })}
      <p className="mt-2 text-xs text-muted">{t("agree.vetNote")}</p>
    </>
  );
}

function RemoveReintro({ trial, id }: { trial: StoredTrial; id: string }) {
  const { t } = useTranslation();
  const remove = useMutation(api.trials.removeReintro);
  const run = useRun();
  return (
    <button
      type="button"
      className="chip shrink-0 text-xs"
      onClick={() => {
        if (confirm(t("trial.removeReintroConfirm"))) run(() => remove({ trialId: trial.id as Id<"trials">, id }));
      }}
    >
      {t("trial.removeSlip")}
    </button>
  );
}

function Slips({ data, trial }: { data: DogData; trial: StoredTrial }) {
  const { t } = useTranslation();
  const run = useRun();
  const remove = useMutation(api.trials.removeSlip);
  const ignore = useMutation(api.trials.ignoreSlip);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [allUnchecked, setAllUnchecked] = useState(false);
  const trialId = trial.id as Id<"trials">;
  const { slips, unchecked } = trialSlips(trial, data.entries, data.foodIndex, data.timeZone, data.today);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 font-bold">{t("trial.slips")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> {t("trial.addSlip")}
        </button>
      </div>
      {slips.length === 0 && <p className="mt-1 text-sm text-muted">{t("trial.noSlips")}</p>}
      <ul className="divide-y divide-line">
        {slips.slice(0, all ? undefined : LISTED).map((s) => (
          <li key={s.id} className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${s.source === "meal" && s.ignored ? "opacity-60" : ""}`}>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{dayFull(s.day)}</span>
              <span className="block break-words text-sm text-muted">
                {s.source === "meal"
                  ? `${s.foods.join(", ")} (${ingredientList(s.ingredients)})${s.ignored ? ` · ${t("trial.ignored")}` : ""}`
                  : `${s.text} · ${t("trial.manual")}`}
              </span>
            </span>
            {s.source === "meal" ? (
              <button type="button" className="chip text-xs" onClick={() => run(() => ignore({ trialId, eventId: s.id as Id<"events">, ignored: !s.ignored }))}>
                {t(s.ignored ? "trial.countAgain" : "trial.notSlip")}
              </button>
            ) : (
              <button type="button" className="chip text-xs" onClick={() => run(() => remove({ trialId, id: s.id }))}>
                {t("trial.removeSlip")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {!all && slips.length > LISTED && (
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setAll(true)}>
          {t("switches.showAll", { n: slips.length })}
        </button>
      )}
      {unchecked.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-semibold">{t("trial.unchecked", { count: unchecked.length })}</summary>
          <p className="text-xs text-muted">{t("trial.uncheckedHint")}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {unchecked.slice(0, allUnchecked ? undefined : LISTED).map((u) => (
              <li key={u.id} className="break-words">
                {dayFull(u.day)}: {u.foods.filter(Boolean).join(", ") || t("trial.noName")}
              </li>
            ))}
          </ul>
          {!allUnchecked && unchecked.length > LISTED && (
            <button type="button" className="mt-1 text-sm font-semibold text-brand" onClick={() => setAllUnchecked(true)}>
              {t("switches.showAll", { n: unchecked.length })}
            </button>
          )}
        </details>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title={t("trial.addSlip")}>
        {adding && <SlipForm trial={trial} last={trialEnd(trial, data.today)} onDone={() => setAdding(false)} />}
      </Sheet>
    </>
  );
}

function SlipForm({ trial, last, onDone }: { trial: StoredTrial; last: Day; onDone: () => void }) {
  const { t } = useTranslation();
  const add = useMutation(api.trials.addSlip);
  const { save, busy } = useSave(onDone);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void save(() => add({ trialId: trial.id as Id<"trials">, day: String(fd.get("day")), text: String(fd.get("text")) }));
      }}
    >
      <div>
        <label className="label" htmlFor="slip-day">{t("switches.date")}</label>
        <input id="slip-day" name="day" type="date" className="input" defaultValue={last} min={trial.start} max={last} required />
      </div>
      <div>
        <label className="label" htmlFor="slip-text">{t("trial.slipWhat")}</label>
        <input id="slip-text" name="text" className="input" maxLength={200} placeholder={t("trial.slipPh")} required />
      </div>
      <button className="btn-primary w-full" disabled={busy}>{t("common.save")}</button>
    </form>
  );
}

function Past({ data, trials }: { data: DogData; trials: StoredTrial[] }) {
  const { t } = useTranslation();
  const run = useRun();
  const reopen = useMutation(api.trials.reopen);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="card p-4">
      <h2 className="font-bold">{t("trial.past")}</h2>
      <ul className="divide-y divide-line">
        {trials.map((x) => {
          return (
            <li key={x.id} className="py-3">
              <p className="break-words font-semibold">{t(x.mode === "only" ? "trial.onlyList" : "trial.avoidList", { list: ingredientList(x.ingredients) })}</p>
              <p className="text-sm text-muted">
                {t("trial.ran", { from: dayFull(x.start), to: dayFull(x.endedOn ?? data.today) })} · {t(x.status === "finished" ? "trial.finished" : "trial.stopped")}
              </p>
              <p className="break-words text-sm">
                {x.conclusion ? t(`trial.${x.conclusion}`) : t("trial.noConclusion")}
                {x.endNote && ` · ${x.endNote}`}
              </p>
              {x.note && <p className="whitespace-pre-wrap break-words text-sm text-muted">{x.note}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="chip text-xs" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
                  {t(open === x.id ? "trial.hideDetails" : "trial.showDetails")}
                </button>
                {!data.trial && (
                  <button
                    type="button"
                    className="chip text-xs"
                    onClick={() => run(() => reopen({ trialId: x.id as Id<"trials"> }))}
                  >
                    {t("trial.reopen")}
                  </button>
                )}
                <Delete trial={x} />
              </div>
              {open === x.id && <PastDetails trial={x} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** How a past trial compared, and its slips; loaded only when asked for. */
function PastDetails({ trial }: { trial: StoredTrial }) {
  const { t } = useTranslation();
  const data = useDogData({ from: addDays(trial.start, -BASELINE_DAYS), to: trial.endedOn });
  if (!data) return <p className="mt-2 text-sm text-muted" role="status">{t("common.loading")}</p>;
  return (
    <div className="mt-3 space-y-4 rounded-xl border border-line p-3">
      <div>
        <Comparisons data={data} trial={trial} />
      </div>
      <div>
        <Slips data={data} trial={trial} />
      </div>
    </div>
  );
}
