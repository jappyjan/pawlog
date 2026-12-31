import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useApp } from "../lib/app";
import { useDogData, type DogData } from "../lib/useDogData";
import { PageHeader } from "../components/PageHeader";
import { useBack } from "../lib/useBack";
import { addDays } from "../lib/analysis/dates";
import { overlapping, windowsAround, type ChangeEvent } from "../lib/analysis/beforeAfter";
import { compareBehaviour, compareCalories, compareRate, compareStool, compareWalking, compareWeight, type Comparison, type Span, type StoolComparison } from "../lib/analysis/compare";
import { BEFORE_AFTER_DAYS } from "../lib/analysis/thresholds";
import { RATES } from "../lib/analysis/vitals";
import { dayFull, ingredientList, num, percent } from "../lib/labels";

const LISTED_DAYS = 365;

export function ComparePage() {
  const { t } = useTranslation();
  const [older, setOlder] = useState(false);
  const [params] = useSearchParams();
  // Outside Compare, which is unmounted while older changes load.
  const [id, setId] = useState(params.get("change") ?? "");
  const [size, setSize] = useState<number>(28);
  // Loaded past the listed year, so the oldest change still has its whole "before" window.
  const data = useDogData(older ? { all: true } : { days: LISTED_DAYS + Math.max(...BEFORE_AFTER_DAYS) });
  return (
    <div className="space-y-4">
      <PageHeader title={t("compare.title")} back={useBack("/health")} />
      <p className="text-sm text-muted">{t("compare.intro")}</p>
      {data ? <Compare data={data} older={older} onOlder={() => setOlder(true)} id={id} setId={setId} size={size} setSize={setSize} /> : <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>}
    </div>
  );
}

function useChangeText() {
  const { t } = useTranslation();
  return (c: ChangeEvent) => {
    const name = c.ingredients ? ingredientList(c.ingredients) : c.name || (c.kind === "medStart" || c.kind === "medEnd" ? t("factor.deletedMed") : "");
    return [t(`change.${c.kind}`), name.length > 60 ? `${name.slice(0, 60)}…` : name].filter(Boolean).join(": ");
  };
}

type Choice = { id: string; setId: (id: string) => void; size: number; setSize: (size: number) => void };

function Compare({ data, older, onOlder, id, setId, size, setSize }: { data: DogData; older: boolean; onOlder: () => void } & Choice) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const changeText = useChangeText();
  // Only changes inside the loaded days can be compared.
  const first = older ? data.from : addDays(data.today, -(LISTED_DAYS - 1));
  const changes = data.changes.filter((c) => c.kind !== "medEnd" && c.kind !== "trialEnd" && c.day >= first && c.day <= data.today).reverse();
  const found = changes.find((c) => c.id === id);
  const chosen = found ?? changes[0];
  // A link can lead to a change from before the listed year.
  const missing = !!id && !found;
  useEffect(() => {
    if (missing && !older) onOlder();
  }, [missing, older, onOlder]);
  const olderButton = !older && (
    <button type="button" className="text-sm font-semibold text-brand" onClick={onOlder}>
      {t("compare.older")}
    </button>
  );
  if (!chosen)
    return (
      <section className="card space-y-2 p-4">
        <p className="text-sm text-muted">{t("compare.none", { name: dog.name })}</p>
        {olderButton}
      </section>
    );

  const w = windowsAround(chosen.day, size, data.today);
  const date = (c: ChangeEvent) => (c.approximate ? t("compare.approx", { date: dayFull(c.day) }) : dayFull(c.day));
  const others = overlapping(data.changes, chosen, w.before, w.after);

  return (
    <>
      <section className="card space-y-3 p-4">
        <div>
          <label className="label" htmlFor="cmp-change">{t("compare.pick")}</label>
          <select id="cmp-change" className="input" value={chosen.id} onChange={(e) => setId(e.target.value)}>
            {changes.map((c) => (
              <option key={c.id} value={c.id}>
                {date(c)} · {changeText(c)}
              </option>
            ))}
          </select>
          <p className="mt-1 break-words text-sm font-semibold">
            {changeText(chosen)} · {date(chosen)}
          </p>
          {missing && older && <p className="mt-1 text-sm text-muted">{t("compare.notFound")}</p>}
          {olderButton}
        </div>
        <fieldset>
          <legend className="label">{t("compare.window")}</legend>
          <div className="flex flex-wrap gap-2">
            {BEFORE_AFTER_DAYS.map((d) => (
              <button key={d} type="button" aria-pressed={size === d} className={`chip ${size === d ? "chip-on" : ""}`} onClick={() => setSize(d)}>
                {t("compare.days", { count: d })}
              </button>
            ))}
          </div>
        </fieldset>
        {w.shortened && <p className="text-sm">{t("compare.shortened", { count: w.days })}</p>}
        {others.length > 0 && (
          <ul className="space-y-1 rounded-xl bg-amber-500/15 p-3 text-sm">
            {others.map((c) => (
              <li key={c.id} className="break-words">⚠️ {t("compare.overlap", { what: changeText(c), date: date(c) })}</li>
            ))}
          </ul>
        )}
      </section>
      <Results data={data} before={w.before} after={w.after} medication={chosen.kind === "medStart"} />
    </>
  );
}

function Results({ data, before, after, medication }: { data: DogData; before: Span; after: Span; medication: boolean }) {
  const { t } = useTranslation();
  type Row = { key: string; name: string; result: Comparison | StoolComparison; format: (v: number, side: "before" | "after") => string; weighIns?: boolean; unsure?: boolean; note?: string };
  const rows: Row[] = data.behaviours
    .filter((b) => !b.archived)
    .map((b) => ({ key: b._id, name: b.name, result: compareBehaviour(data.days, b._id, before, after), format: (v: number) => t("patterns.ofThree", { avg: num(v, 1) }) }));
  const stool = compareStool(data.days, before, after);
  rows.push({
    key: "stool",
    name: t("compare.stool"),
    result: stool,
    format: (v, side) => t("patterns.score", { avg: num(v, 1), loose: percent((side === "before" ? stool.looseBefore : stool.looseAfter) ?? 0) }),
  });
  rows.push({ key: "weight", name: t("compare.weight"), result: compareWeight(data.days, before, after), format: (v) => `${num(v, 1)} kg`, weighIns: true });

  const calories = compareCalories(data.days, before, after, data.today);
  rows.push({
    key: "calories",
    name: t("compare.calories"),
    result: calories,
    format: (v) => `${num(v)} kcal`,
    unsure: calories.unsure,
    note: calories.estimate ? t("compare.estimate") : undefined,
  });
  rows.push({ key: "walking", name: t("compare.walking"), result: compareWalking(data.days, before, after), format: (v) => `${num(v)} min` });
  for (const r of RATES) {
    const result = compareRate(data.days, r, before, after);
    if (result.before.n || result.after.n) rows.push({ key: r, name: t(`compare.${r}`), result, format: (v) => num(v) });
  }

  return (
    <section className="card p-4">
      <p className="text-xs text-muted">
        {t("compare.before")}: {dayFull(before.from)} – {dayFull(before.to)}
        <br />
        {t("compare.after")}: {dayFull(after.from)} – {dayFull(after.to)}
      </p>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="py-3">
            <p className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="min-w-0 break-words font-semibold">{r.name}</span>
              <span className="text-xs font-semibold text-muted">{r.result.change ? t(`compare.${r.result.change}`) : t(r.unsure ? "compare.unsure" : "compare.tooFew")}</span>
            </p>
            <dl className="mt-1 grid grid-cols-2 gap-2 text-sm">
              {(["before", "after"] as const).map((side) => (
                <div key={side} className="min-w-0 rounded-lg bg-bg px-2 py-1.5">
                  <dt className="text-xs text-muted">{t(`compare.${side}`)}</dt>
                  <dd className="break-words font-semibold tabular-nums">{r.result[side].avg === null ? "–" : r.format(r.result[side].avg!, side)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-xs text-muted">
              {t(r.weighIns ? "compare.weighIns" : "compare.counts", { before: r.result.before.n, after: r.result.after.n })}
              {r.note && ` · ${r.note}`}
            </p>
          </li>
        ))}
      </ul>
      {medication && <p className="text-xs text-muted">{t("agree.med")}</p>}
    </section>
  );
}
