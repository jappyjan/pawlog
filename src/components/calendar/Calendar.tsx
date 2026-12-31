import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "../../lib/app";
import { useDogData, useHouseholdDay, type DogData } from "../../lib/useDogData";
import { addDays, addMonths, dayRange, dayToDate, monthOfDay, weekday, type Day } from "../../lib/analysis/dates";
import { metricValue, type Metric } from "../../lib/analysis/metrics";
import { RATES, type Rate } from "../../lib/analysis/vitals";
import { IDEAL_STOOL_CENTRE } from "../../lib/analysis/thresholds";
import { fmt } from "../../lib/format";
import { dayFull, num } from "../../lib/labels";
import { DaySheet } from "./DaySheet";

type Key = string;
const PAGE = 3;

export function Calendar() {
  const { t } = useTranslation();
  const { today } = useHouseholdDay();
  const [months, setMonths] = useState(PAGE);
  const first = `${addMonths(monthOfDay(today), -(months - 1))}-01`;
  const data = useDogData({ from: first });
  // Earlier months keep the grid on screen while they load.
  const [last, setLast] = useState<DogData | null>(null);
  if (data && data !== last) setLast(data);
  const shown = data ?? last;

  if (!shown) return <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>;
  return (
    <>
      <Grid data={shown} months={data ? months : months - PAGE} />
      {!data && <p className="text-center text-muted" role="status">{t("common.loading")}</p>}
      <button type="button" className="btn-ghost w-full" onClick={() => setMonths(months + PAGE)} disabled={!data}>
        {t("calendar.earlier")}
      </button>
    </>
  );
}

function Grid({ data, months }: { data: DogData; months: number }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const behaviours = data.behaviours.filter((b) => !b.archived);
  const [metric, setMetric] = useState<Key>(behaviours[0] ? `b:${behaviours[0]._id}` : "stool");
  const [open, setOpen] = useState<Day | null>(null);

  const options: { key: Key; label: string }[] = [
    ...behaviours.map((b) => ({ key: `b:${b._id}`, label: b.name })),
    { key: "stool", label: t("calendar.stool") },
    { key: "walking", label: t("calendar.walking") },
    { key: "calories", label: t("calendar.calories") },
    { key: "weight", label: t("calendar.weight") },
    // Only once there is something to see.
    ...RATES.filter((r) => [...data.days.values()].some((d) => d[r])).map((r) => ({ key: r, label: t(`calendar.${r}`) })),
    { key: "marked", label: t("calendar.marked") },
  ];
  const selected = options.some((o) => o.key === metric) ? metric : "stool";

  /** The square's text, the same said in full, and how strong its colour is (0–1); null when nothing is logged. */
  const value = (day: Day): { text: string; spoken: string; level: number } | null => {
    const d = data.days.get(day);
    if (!d) return null;
    if (selected === "marked") return d.marked ? { text: "✓", spoken: t("calendar.marked"), level: 0.6 } : null;
    if (selected === "calories") {
      if (d.food?.unknownKcal) return { text: "?", spoken: t("marks.unknownKcal"), level: 0 };
      if (!d.food && !d.marked) return null;
      const kcal = d.food?.kcal ?? 0;
      return { text: num(kcal / 100, kcal < 1000 ? 1 : 0), spoken: t("marks.kcal", { kcal: num(kcal) }), level: Math.min(1, kcal / ((dog.kcalGoalPerDay ?? 1000) * 1.3)) };
    }
    const m: Metric = selected.startsWith("b:") ? { kind: "behaviour", id: selected.slice(2) } : { kind: selected as "stool" | "walking" | "weight" | Rate };
    if (m.kind === "calories") return null;
    const v = metricValue(d, m);
    if (v === null) return null;
    switch (m.kind) {
      case "behaviour":
        return { text: num(v), spoken: t("patterns.ofThree", { avg: num(v) }), level: v / 3 };
      case "stool":
        return { text: num(v, Number.isInteger(v) ? 0 : 1), spoken: t("vetSummary.score", { score: num(v, Number.isInteger(v) ? 0 : 1) }), level: Math.min(1, Math.max(0, Math.abs(v - IDEAL_STOOL_CENTRE) - 0.5) / 3) };
      case "walking":
        return { text: num(v), spoken: `${num(v)} min`, level: Math.min(1, v / 150) };
      case "weight":
        return { text: num(v, 1), spoken: `${num(v, 1)} kg`, level: 0.25 };
      case "breathing":
      case "pulse":
        return { text: num(v), spoken: t("topics.rate.perMin", { value: num(v) }), level: Math.min(1, v / (m.kind === "breathing" ? 45 : 160)) };
    }
  };

  const hint = selected.startsWith("b:") ? t("calendar.behaviourHint") : selected === "stool" ? t("calendar.stoolHint") : selected === "calories" ? t("calendar.caloriesHint") : selected === "walking" ? t("calendar.walkingHint") : selected === "breathing" || selected === "pulse" ? t("calendar.rateHint") : "";
  const monday = "2024-01-01";

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:flex-wrap" role="group" aria-label={t("calendar.metric")}>
        {options.map((o) => (
          <button key={o.key} type="button" aria-pressed={selected === o.key} className={`chip shrink-0 ${selected === o.key ? "chip-on" : ""}`} onClick={() => setMetric(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">
        {t("calendar.unlogged")} {hint}
      </p>
      {Array.from({ length: months }, (_, i) => addMonths(monthOfDay(data.today), -i)).map((month) => {
        const start = `${month}-01`;
        const end = addDays(`${addMonths(month, 1)}-01`, -1);
        return (
          <section key={month} className="card p-3">
            <h2 className="mb-2 px-1 font-bold">{fmt(dayToDate(start), t("fmt.monthYear"))}</h2>
            <div className="grid grid-cols-7 gap-1 text-center">
              {dayRange(monday, "2024-01-07").map((d) => (
                <span key={d} className="text-[11px] font-semibold text-muted" aria-hidden>
                  {fmt(dayToDate(d), "EEEEEE")}
                </span>
              ))}
              {Array.from({ length: weekday(start) }, (_, i) => (
                <span key={`pad${i}`} />
              ))}
              {dayRange(start, end).map((day) => {
                const future = day > data.today;
                const v = future ? null : value(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={future}
                    onClick={() => setOpen(day)}
                    aria-label={t("calendar.dayLabel", { day: dayFull(day), value: v ? v.spoken : t("timeline.notLogged") })}
                    className={`flex aspect-square min-w-0 flex-col items-center justify-center rounded-lg border text-center leading-tight ${v ? "border-transparent" : "border-dashed border-line"} ${day === data.today ? "ring-2 ring-brand" : ""} ${future ? "opacity-30" : ""}`}
                    style={v ? { background: `color-mix(in srgb, var(--color-brand) ${Math.round(10 + v.level * 55)}%, var(--color-card))` } : undefined}
                  >
                    <span className={`text-[10px] ${v ? "text-ink" : "text-muted"}`}>{Number(day.slice(8))}</span>
                    <span className="text-xs font-bold tabular-nums">{v?.text ?? " "}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      <DaySheet data={data} day={open} onClose={() => setOpen(null)} onDay={setOpen} />
    </>
  );
}
