import { useState } from "react";
import { useMutation } from "convex/react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useApp } from "../lib/app";
import { useDogData, type DogData } from "../lib/useDogData";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { TagForm } from "../components/health/Untagged";
import { FoodSheet } from "../components/FoodSheet";
import { TrialSheet, type StoredTrial, type TrialForm } from "../components/trial/TrialSheet";
import { TrialSteps } from "../components/trial/TrialSteps";
import { TrialChart } from "../components/trial/TrialChart";
import { PageHeader } from "../components/PageHeader";
import { dayOf } from "../lib/analysis/dates";
import { resolveItem } from "../lib/analysis/foods";
import { checkItems, reintroSpans, trialSlips } from "../lib/analysis/trial";
import { trialComparison, type TrialMetric } from "../lib/analysis/trialCompare";
import { compareBehaviour, compareStool, type Comparison, type StoolComparison } from "../lib/analysis/compare";
import { MIN_DAYS_SIDE } from "../lib/analysis/thresholds";
import type { FoodInfo } from "../lib/analysis/types";
import { errorMessage } from "../lib/format";
import { dayFull, ingredientLabel, ingredientList, num, percent } from "../lib/labels";

export function TrialPage() {
  const { dog } = useApp();
  const { t } = useTranslation();
  const data = useDogData({ days: 182 });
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
          {trial.mode === "only" && <WouldBreak data={data} trial={trial} />}
          <Comparisons data={data} trial={trial} />
          <Slips data={data} trial={trial} />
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
  return (
    <button
      type="button"
      className="chip text-red-600 dark:text-red-400"
      onClick={() => {
        if (confirm(t("trial.deleteConfirm"))) void remove({ trialId: trial.id as Id<"trials"> });
      }}
    >
      <Trash2 className="size-3.5" aria-hidden /> {t("trial.delete")}
    </button>
  );
}

/** Food eaten since the start that an "only these" trial does not cover, with one-tap fixes. */
function WouldBreak({ data, trial }: { data: DogData; trial: StoredTrial }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useMutation(api.trials.update);
  const [tagging, setTagging] = useState<FoodInfo | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const rows = new Map<string, { name: string; food?: FoodInfo; bad: string[] | null }>();
  for (const e of data.entries) {
    if (e.type !== "meal" || e.appetite === "none") continue;
    const day = dayOf(e.at, data.timeZone);
    if (day < trial.start) continue;
    for (const item of e.items ?? []) {
      const food = resolveItem(item, data.foodIndex);
      const check = checkItems(trial, [item], data.foodIndex, day);
      const bad = check.unknown.length ? null : (check.breaks[0]?.ingredients ?? []);
      if (bad?.length === 0) continue;
      rows.set(food?.id ?? item.name.toLowerCase(), { name: food?.name ?? item.name, food, bad });
    }
  }

  const allow = async (ingredients: string[]) => {
    try {
      await update({
        trialId: trial.id as Id<"trials">,
        mode: trial.mode,
        ingredients: [...trial.ingredients, ...ingredients],
        start: trial.start,
        weeks: trial.weeks,
        note: trial.note,
      });
    } catch (e) {
      toast({ text: errorMessage(e), error: true });
    }
  };

  if (!rows.size && !tagging && adding === null) return null;
  return (
    <section className="card p-4">
      <h2 className="font-bold">{t("trial.wouldBreak")}</h2>
      <ul className="divide-y divide-line">
        {[...rows].map(([key, r]) => (
          <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="min-w-0">
              <span className="block break-words text-sm font-semibold">{r.name}</span>
              <span className="block break-words text-xs text-muted">{r.bad ? ingredientList(r.bad) : t("trial.unknown")}</span>
            </span>
            {r.bad ? (
              <button type="button" className="chip text-xs" onClick={() => void allow(r.bad!)}>
                {t("trial.allow", { what: r.bad.map(ingredientLabel).join(", ") })}
              </button>
            ) : r.food ? (
              <button type="button" className="chip text-xs" onClick={() => setTagging(r.food!)}>
                <Tag className="size-3.5" aria-hidden /> {t("trial.tagIt")}
              </button>
            ) : (
              <button type="button" className="chip text-xs" onClick={() => setAdding(r.name)}>
                <Plus className="size-3.5" aria-hidden /> {t("untagged.addFood")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Sheet open={tagging !== null} onClose={() => setTagging(null)} title={t("food.tagTitle", { name: tagging?.name ?? "" })}>
        {tagging && <TagForm key={tagging.id} food={tagging} onDone={() => setTagging(null)} />}
      </Sheet>
      <FoodSheet open={adding !== null} onClose={() => setAdding(null)} initialName={adding ?? undefined} />
    </section>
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
    <section className="card p-4">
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
              <RemoveReintro trial={trial} id={r.id} />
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
    </section>
  );
}

function RemoveReintro({ trial, id }: { trial: StoredTrial; id: string }) {
  const { t } = useTranslation();
  const remove = useMutation(api.trials.removeReintro);
  return (
    <button type="button" className="chip shrink-0 text-xs" onClick={() => void remove({ trialId: trial.id as Id<"trials">, id })}>
      {t("trial.removeSlip")}
    </button>
  );
}

function Slips({ data, trial }: { data: DogData; trial: StoredTrial }) {
  const { t } = useTranslation();
  const toast = useToast();
  const add = useMutation(api.trials.addSlip);
  const remove = useMutation(api.trials.removeSlip);
  const ignore = useMutation(api.trials.ignoreSlip);
  const [adding, setAdding] = useState(false);
  const trialId = trial.id as Id<"trials">;
  const { slips, unchecked } = trialSlips(trial, data.entries, data.foodIndex, data.timeZone, data.today);
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 font-bold">{t("trial.slips")}</h2>
        <button type="button" className="btn-soft shrink-0 px-3 py-2 text-sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> {t("trial.addSlip")}
        </button>
      </div>
      {slips.length === 0 && <p className="mt-1 text-sm text-muted">{t("trial.noSlips")}</p>}
      <ul className="divide-y divide-line">
        {slips.map((s) => (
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
              <button type="button" className="chip text-xs" onClick={() => void ignore({ trialId, eventId: s.id as Id<"events">, ignored: !s.ignored })}>
                {t(s.ignored ? "trial.countAgain" : "trial.notSlip")}
              </button>
            ) : (
              <button type="button" className="chip text-xs" onClick={() => void remove({ trialId, id: s.id })}>
                {t("trial.removeSlip")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {unchecked.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-semibold">{t("trial.unchecked", { count: unchecked.length })}</summary>
          <p className="text-xs text-muted">{t("trial.uncheckedHint")}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {unchecked.slice(0, 50).map((u) => (
              <li key={u.id} className="break-words">
                {dayFull(u.day)}: {u.foods.filter(Boolean).join(", ") || t("trial.noName")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title={t("trial.addSlip")}>
        {adding && (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              try {
                await add({ trialId, day: String(fd.get("day")), text: String(fd.get("text")) });
                setAdding(false);
              } catch (err) {
                toast({ text: errorMessage(err), error: true });
              }
            }}
          >
            <div>
              <label className="label" htmlFor="slip-day">{t("switches.date")}</label>
              <input id="slip-day" name="day" type="date" className="input" defaultValue={data.today} min={trial.start} max={data.today} required />
            </div>
            <div>
              <label className="label" htmlFor="slip-text">{t("trial.slipWhat")}</label>
              <input id="slip-text" name="text" className="input" maxLength={200} placeholder={t("trial.slipPh")} required />
            </div>
            <button className="btn-primary w-full">{t("common.save")}</button>
          </form>
        )}
      </Sheet>
    </section>
  );
}

function Past({ data, trials }: { data: DogData; trials: StoredTrial[] }) {
  const { t } = useTranslation();
  const toast = useToast();
  const reopen = useMutation(api.trials.reopen);
  return (
    <section className="card p-4">
      <h2 className="font-bold">{t("trial.past")}</h2>
      <ul className="divide-y divide-line">
        {trials.map((x) => {
          const info = x as StoredTrial & { conclusion?: "cameBack" | "noChange" | "unclear"; endNote?: string };
          return (
            <li key={x.id} className="py-3">
              <p className="break-words font-semibold">{t(x.mode === "only" ? "trial.onlyList" : "trial.avoidList", { list: ingredientList(x.ingredients) })}</p>
              <p className="text-sm text-muted">
                {t("trial.ran", { from: dayFull(x.start), to: dayFull(x.endedOn ?? data.today) })} · {t(x.status === "finished" ? "trial.finished" : "trial.stopped")}
              </p>
              <p className="break-words text-sm">
                {info.conclusion ? t(`trial.${info.conclusion}`) : t("trial.noConclusion")}
                {info.endNote && ` · ${info.endNote}`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {!data.trial && (
                  <button
                    type="button"
                    className="chip text-xs"
                    onClick={() => void reopen({ trialId: x.id as Id<"trials"> }).catch((e) => toast({ text: errorMessage(e), error: true }))}
                  >
                    {t("trial.reopen")}
                  </button>
                )}
                <Delete trial={x} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
