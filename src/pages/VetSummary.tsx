import { useState } from "react";
import { Copy, Printer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EARLIEST_DAY } from "../../convex/limits";
import { useApp } from "../lib/app";
import { useDogData, useHouseholdDay, type DogData } from "../lib/useDogData";
import { PageHeader } from "../components/PageHeader";
import { useToast } from "../components/Toast";
import { addDays, type Day } from "../lib/analysis/dates";
import { basics, vetSummary } from "../lib/vetSummary";
import { TREND_DAYS } from "../lib/analysis/thresholds";
import { dayFull } from "../lib/labels";
import { errorMessage } from "../lib/format";

const PERIODS = { w4: 28, m3: 91, m6: 182, y1: 365 } as const;
type PeriodKey = keyof typeof PERIODS | "custom";

export function VetSummaryPage() {
  const { t } = useTranslation();
  const { today } = useHouseholdDay();
  const [period, setPeriod] = useState<PeriodKey>("m3");
  const [custom, setCustom] = useState({ from: addDays(today, -27), to: today });
  // While a year is being typed the field holds dates like 0002-05-03; those are not used.
  const to = period === "custom" && custom.to >= EARLIEST_DAY && custom.to < today ? custom.to : today;
  const from = period === "custom" ? (custom.from >= EARLIEST_DAY && custom.from <= to ? custom.from : to) : addDays(today, -(PERIODS[period] - 1));
  // The weight trend needs the weeks before the period's end too.
  const trend = addDays(to, -TREND_DAYS);
  const recent = addDays(today, -181);
  const load = [from, trend, recent].sort()[0];
  const data = useDogData({ from: load });

  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <PageHeader title={t("vetSummary.title")} back="/health/vet" />
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("vetSummary.period")}>
          {([...Object.keys(PERIODS), "custom"] as PeriodKey[]).map((k) => (
            <button key={k} type="button" aria-pressed={period === k} className={`chip ${period === k ? "chip-on" : ""}`} onClick={() => setPeriod(k)}>
              {t(`vetSummary.${k}`)}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            {(["from", "to"] as const).map((k) => (
              <div key={k} className="min-w-0">
                <label className="label" htmlFor={`vs-${k}`}>{t(`vetSummary.${k}`)}</label>
                <input id={`vs-${k}`} type="date" className="input" min={EARLIEST_DAY} max={today} value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} />
              </div>
            ))}
          </div>
        )}
      </div>
      {data ? <Page data={data} from={from} to={to} /> : <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>}
    </div>
  );
}

function Page({ data, from, to }: { data: DogData; from: Day; to: Day }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const toast = useToast();
  const sections = vetSummary(dog, data, from, to);
  const head = [`${t("vetSummary.title")}: ${dog.name}`, basics(dog), t("vetSummary.range", { from: dayFull(from), to: dayFull(to) })].filter(Boolean);
  const text = [...head, ...sections.flatMap((s) => ["", s.title, ...s.lines.map((l) => `- ${l}`)]), "", t("vetSummary.disclaimer")].join("\n");

  return (
    <>
      <div className="flex gap-2 print:hidden">
        <button type="button" className="btn-primary flex-1" onClick={() => window.print()}>
          <Printer className="size-4" /> {t("vetSummary.print")}
        </button>
        <button
          type="button"
          className="btn-soft flex-1"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => toast({ text: t("common.copied") }),
              (e) => toast({ text: errorMessage(e), error: true }),
            )
          }
        >
          <Copy className="size-4" /> {t("vetSummary.copy")}
        </button>
      </div>
      <article className="card break-words p-4 text-sm print:border-0 print:p-0 print:text-[10px] print:leading-snug">
        <h2 className="text-xl font-extrabold">{head[0]}</h2>
        {head.slice(1).map((line) => (
          <p key={line} className="text-muted">{line}</p>
        ))}
        {sections.map((s, i) => (
          <section key={i} className="mt-3 break-inside-avoid print:mt-2">
            <h3 className="border-b border-line font-bold">{s.title}</h3>
            <ul>
              {s.lines.map((l, k) => (
                <li key={k}>{l}</li>
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-4 border-t border-line pt-2 font-semibold print:mt-2">{t("vetSummary.disclaimer")}</p>
      </article>
    </>
  );
}
