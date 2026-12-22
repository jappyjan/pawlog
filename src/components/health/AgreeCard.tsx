import { useMemo } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { QuestionCard } from "./shared";
import { Untagged } from "./Untagged";
import { PatternNotes, PatternNumbers } from "../PatternNumbers";
import { TrialSteps } from "../trial/TrialSteps";
import { TrialChart } from "../trial/TrialChart";
import { useApp } from "../../lib/app";
import type { DogData } from "../../lib/useDogData";
import { useFactorLabel } from "../../lib/useFactorLabel";
import { changeFor } from "../../lib/analysis/changes";
import { compareLink } from "../../lib/compareLink";
import { addDays, dayRange } from "../../lib/analysis/dates";
import { factorContext, factorsOf } from "../../lib/analysis/factors";
import { isWorse, judge, measure, WINDOWS, type Outcome, type PatternRow } from "../../lib/analysis/patterns";
import { treatLimit } from "../../lib/analysis/feeding";
import { dayFull, ingredientList } from "../../lib/labels";

/** How far back the card looks. */
const DAYS = 182;

export function AgreeCard({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const limit = treatLimit(dog.treatLimitPct);

  // Ingredients and medications against every behaviour and stool, judged as one family.
  const { rows, compared, ctx } = useMemo(() => {
    const from = addDays(data.today, -(DAYS - 1));
    const ctx = factorContext(data.days, data.medicationDays, limit);
    const factors = factorsOf(data.days, data.medicationDays, data.today, from).filter((f) => f.kind === "ingredient" || f.kind === "medication");
    const calendar = dayRange(from, data.today);
    const outcomes: Outcome[] = [...data.behaviours.filter((b) => !b.archived).map((b): Outcome => ({ kind: "behaviour", id: b._id })), { kind: "stool" }];
    const measured = outcomes.flatMap((o) => factors.map((f) => measure(f, o, o.kind === "stool" ? WINDOWS.stool : WINDOWS.twoWeeks, ctx, calendar)));
    return { ...judge(measured), ctx };
  }, [data, limit]);

  const factorLabel = useFactorLabel(data, ctx);
  const outcomeLabel = (o: Outcome) => (o.kind === "stool" ? t("factor.stool") : (data.behaviours.find((b) => b._id === o.id)?.name ?? ""));
  const sentence = (r: PatternRow) => t(isWorse(r) ? "agree.goesWorse" : "agree.goesBetter", { factor: factorLabel(r.factor), outcome: outcomeLabel(r.outcome) });

  const stands = rows.filter((r) => r.verdict === "standsOut");
  const possible = rows.filter((r) => r.verdict === "possible");
  const short = rows.filter((r) => r.verdict === "fewPeriods" && r.meaningful);
  const names = (list: PatternRow[]) => [...new Set(list.map((r) => factorLabel(r.factor)))].join(", ");
  const everyDay = names(rows.filter((r) => r.everyDay && r.factor.kind === "ingredient"));
  const judged = rows.some((r) => r.verdict !== "tooFew" && r.verdict !== "fewPeriods");
  const hasMedication = [...stands, ...possible, ...short].some((r) => r.factor.kind === "medication");
  // The question is about what does not agree; what goes with better days is said apart.
  const worseStands = stands.filter(isWorse);
  const worsePossible = possible.filter(isWorse);
  const better = [...stands, ...possible].filter((r) => !isWorse(r));
  const listed = [...worseStands, ...worsePossible, ...better].slice(0, 5);
  const answer = worseStands.length
    ? t("agree.standsOut", { list: names(worseStands) })
    : worsePossible.length
      ? t("agree.possible", { list: names(worsePossible) })
      : judged
        ? t("agree.nothing")
        : t("agree.tooFew");
  const shortFactors = [...new Map(short.map((r) => [`${r.factor.kind}:${r.factor.id}`, r.factor])).values()];
  const links = shortFactors.map((f) => ({ what: factorLabel(f), change: changeFor(f, data.changes, data.switches, data.foodIndex) }));
  const trial = data.trial;

  return (
    <QuestionCard question={t("agree.q", { name: dog.name })} answer={
        <>
          <p>{answer}</p>
          {better.length > 0 && <p className="mt-1 text-sm text-muted">{t("agree.better", { list: better.map((r) => `${factorLabel(r.factor)} (${outcomeLabel(r.outcome)})`).join(", ") })}</p>}
        </>
      }
    >
      {listed.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {listed.map((r) => (
            <li key={`${r.factor.kind}:${r.factor.id}:${r.outcome.kind === "stool" ? "stool" : r.outcome.id}`} className="py-2">
              <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="min-w-0 break-words font-semibold">{sentence(r)}</span>
                <span className="text-xs font-semibold text-muted">{t(`verdict.${r.verdict as "standsOut" | "possible"}`)}</span>
              </p>
              <PatternNumbers row={r} />
              <div className="mt-1 text-xs text-muted">
                <PatternNotes row={r} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 space-y-1 text-xs text-muted">
        {[1, 2].map((n) => {
          const list = short.filter((r) => r.periods === n);
          return list.length > 0 && <p key={n}>{t(n === 1 ? "agree.onePeriod" : "agree.twoPeriods", { list: names(list) })}</p>;
        })}
        {links.map(
          ({ what, change }) =>
            change && (
              <p key={`${what}:${change}`}>
                <Link to={compareLink(change)} className="font-semibold text-brand">{t("agree.compare", { what })}</Link>
              </p>
            ),
        )}
        {links.some((l) => !l.change) && (
          <p>
            <Link to={compareLink()} className="font-semibold text-brand">{t("patterns.beforeAfter")}</Link>
          </p>
        )}
        {everyDay && <p>{t("agree.everyDay", { list: everyDay })}</p>}
        {compared > 0 && <p>{t("agree.compared", { count: compared })}</p>}
        <p>{t("agree.windows")}</p>
        {hasMedication && <p>{t("agree.med")}</p>}
        <p>{t("agree.vetNote")}</p>
      </div>
      <Link to="/patterns" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand">
        {t("agree.allPatterns")} <ChevronRight className="size-4" aria-hidden />
      </Link>

      <div className="mt-3 rounded-xl border border-line p-3">
        <h3 className="text-sm font-bold">{t("trial.title")}</h3>
        {trial ? (
          <>
            <p className="break-words text-sm text-muted">
              {t(trial.mode === "only" ? "trial.onlyList" : "trial.avoidList", { list: ingredientList(trial.ingredients) })} · {t("trial.since", { date: dayFull(trial.start) })}
            </p>
            <TrialSteps trial={trial} today={data.today} />
            <TrialChart data={data} trial={trial} metric={data.behaviours.find((b) => !b.archived) ? { kind: "behaviour", id: data.behaviours.find((b) => !b.archived)!._id } : { kind: "stool" }} />
          </>
        ) : (
          <p className="text-sm text-muted">{t("trial.intro", { name: dog.name })}</p>
        )}
        <Link to="/trial" className="btn-soft mt-2 w-full py-2 text-sm">
          {t(trial ? "agree.openTrial" : "agree.startTrial")}
        </Link>
      </div>

      <div className="mt-3 empty:hidden">
        <Untagged data={data} />
      </div>
    </QuestionCard>
  );
}
