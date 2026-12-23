import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useApp } from "../lib/app";
import { useDogData, type DogData } from "../lib/useDogData";
import { useFactorLabel } from "../lib/useFactorLabel";
import { compareLink } from "../lib/compareLink";
import { PageHeader } from "../components/PageHeader";
import { PatternNotes, PatternNumbers } from "../components/PatternNumbers";
import { changeFor } from "../lib/analysis/changes";
import { addDays } from "../lib/analysis/dates";
import { factorContext, factorsOf } from "../lib/analysis/factors";
import { isWorse, patterns, WINDOWS, type Outcome, type PatternRow } from "../lib/analysis/patterns";
import { treatLimit } from "../lib/analysis/feeding";

const DAYS = 365;
type WindowKey = "nextDay" | "threeDays" | "twoWeeks";

export function PatternsPage() {
  const { t } = useTranslation();
  const data = useDogData({ days: DAYS });
  return (
    <div className="space-y-4">
      <PageHeader title={t("patterns.title")} back="/health/reaction" />
      <p className="text-sm text-muted">{t("patterns.intro")}</p>
      {data ? <Results data={data} /> : <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>}
    </div>
  );
}

function Results({ data }: { data: DogData }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const behaviours = data.behaviours.filter((b) => !b.archived);
  const [outcomeId, setOutcomeId] = useState<string>(behaviours[0]?._id ?? "stool");
  const [picked, setPicked] = useState<WindowKey | null>(null);
  const [all, setAll] = useState(false);
  const stool = outcomeId === "stool" || !behaviours.some((b) => b._id === outcomeId);
  const windowKey = picked ?? (stool ? "threeDays" : "twoWeeks");
  // For stool, three days are the day itself and the two before.
  const window = stool && windowKey === "threeDays" ? WINDOWS.stool : WINDOWS[windowKey];
  const limit = treatLimit(dog.treatLimitPct);

  const { rows, compared, ctx } = useMemo(() => {
    const from = addDays(data.today, -(DAYS - 1));
    const ctx = factorContext(data.days, data.medicationDays, limit);
    const outcome: Outcome = stool ? { kind: "stool" } : { kind: "behaviour", id: outcomeId };
    const factors = factorsOf(data.days, data.medicationDays, data.today, from);
    return { ...patterns(factors, outcome, window, ctx, from, data.today), ctx };
  }, [data, limit, stool, outcomeId, window]);

  const factorLabel = useFactorLabel(data, ctx);
  // Something never seen on either side says nothing at all.
  const usable = rows.filter((r) => r.with.n + r.without.n > 0 && r.with.n > 0);
  const shown = all ? usable : usable.slice(0, 15);

  return (
    <>
      <section className="card space-y-3 p-4">
        <div>
          <label className="label" htmlFor="pat-outcome">{t("patterns.outcome")}</label>
          <select id="pat-outcome" className="input" value={stool ? "stool" : outcomeId} onChange={(e) => setOutcomeId(e.target.value)}>
            {behaviours.map((b) => (
              <option key={b._id} value={b._id}>{b.name}</option>
            ))}
            <option value="stool">{t("factor.stool")}</option>
          </select>
        </div>
        <fieldset>
          <legend className="label">{t("patterns.window")}</legend>
          <div className="flex flex-wrap gap-2">
            {(["nextDay", "threeDays", "twoWeeks"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={windowKey === k} className={`chip ${windowKey === k ? "chip-on" : ""}`} onClick={() => setPicked(k)}>
                {t(`patterns.${k}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-muted">
          {stool && windowKey === "threeDays"
            ? t("patterns.windowStool")
            : windowKey === "nextDay"
              ? t("patterns.windowNext")
              : t("patterns.windowDays", { count: window.to })}
          {!stool && windowKey === "nextDay" && ` ${t("patterns.weakForSkin")}`}
        </p>
        {compared > 0 && <p className="text-sm">{t("patterns.compared", { count: compared })}</p>}
        <p className="text-xs text-muted">{t("agree.vetNote")}</p>
      </section>

      {usable.length === 0 && <p className="card p-4 text-sm text-muted">{t("patterns.empty")}</p>}
      <ul className="space-y-3">
        {shown.map((r) => (
          <Row key={`${r.factor.kind}:${r.factor.id}`} row={r} label={factorLabel(r.factor)} change={changeFor(r.factor, data.changes, data.switches, data.foodIndex)} />
        ))}
      </ul>
      {!all && usable.length > shown.length && (
        <button type="button" className="btn-soft w-full" onClick={() => setAll(true)}>
          {t("switches.showAll", { n: usable.length })}
        </button>
      )}
    </>
  );
}

function Row({ row, label, change }: { row: PatternRow; label: string; change?: string }) {
  const { t } = useTranslation();
  const verdict =
    row.everyDay ? "everyDay" : row.verdict === "fewPeriods" ? (row.periods === 2 ? "twoPeriods" : "onePeriod") : row.verdict;
  const notable = row.verdict === "standsOut" || row.verdict === "possible";
  return (
    <li className={`card p-4 ${row.verdict === "tooFew" && !row.noDaysWithout ? "opacity-70" : ""}`}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="min-w-0 break-words font-bold">{label}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${notable ? "bg-brand-soft text-brand-ink" : "text-muted"}`}>
          {t(`verdict.${verdict}`)}
          {notable && ` · ${t(isWorse(row) ? "compare.worse" : "compare.better")}`}
        </span>
      </p>
      <PatternNumbers row={row} />
      <div className="mt-1 space-y-0.5 text-xs text-muted">
        {row.noDaysWithout && <p>{t("patterns.noDays")}</p>}
        <PatternNotes row={row} />
        {row.factor.kind === "medication" && notable && <p>{t("agree.med")}</p>}
      </div>
      {row.verdict === "fewPeriods" && (
        <Link to={compareLink(change)} state={{ from: "/patterns" }} className="mt-1 inline-block text-sm font-semibold text-brand">{t("patterns.beforeAfter")}</Link>
      )}
    </li>
  );
}
