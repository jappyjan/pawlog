import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useApp } from "../lib/app";
import { useDogData, type DogData, type Range } from "../lib/useDogData";
import { PageHeader } from "../components/PageHeader";
import { useBack } from "../lib/useBack";
import { buckets, type Bucket } from "../lib/analysis/buckets";
import { addDays, dayOf, type Day } from "../lib/analysis/dates";
import { mainFoodDays } from "../lib/analysis/switches";
import { RATES } from "../lib/analysis/vitals";
import { bucketCalories, bucketStats, foodPeriods, joinsWeights, type Period } from "../lib/analysis/timeline";
import { dayShort, dayFull, ingredientList, num } from "../lib/labels";

const RANGES = { m3: 91, m6: 182, y1: 365, all: null } as const;
type RangeKey = keyof typeof RANGES;

export function TimelinePage() {
  const { t } = useTranslation();
  const [range, setRange] = useState<RangeKey>("m3");
  const days = RANGES[range];
  const query: Range = days === null ? { all: true } : { days };
  const data = useDogData(query);
  return (
    <div className="space-y-4">
      <PageHeader title={t("timeline.title")} back={useBack("/health")} />
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("timeline.range")}>
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <button key={k} type="button" aria-pressed={range === k} className={`chip ${range === k ? "chip-on" : ""}`} onClick={() => setRange(k)}>
            {t(`timeline.${k}`)}
          </button>
        ))}
      </div>
      {data ? <Lanes key={range} data={data} days={days} /> : <p className="card p-4 text-sm text-muted" role="status">{t("common.loading")}</p>}
    </div>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

type Lane = {
  key: string;
  title: string;
  /** What the marker shapes mean. */
  legend?: string;
  height: number;
  /** What the readout says for a bucket. */
  read: (i: number) => string;
  draw: (x: (i: number) => number, w: number) => ReactNode;
};

const COLORS = { behaviour: "#8b5cf6", stool: "#a16207", weight: "var(--color-brand)", calories: "#f97316", walking: "#10b981", food: "#0ea5e9", med: "#14b8a6", breathing: "#0891b2", pulse: "#ec4899" };

function buildLanes(data: DogData, bins: Bucket[], from: Day, t: TFunction): Lane[] {
  const n = (count: number) => t("timeline.days", { count });
  const out: Lane[] = [];
  const bars = (key: string, title: string, stats: { avg: number | null; n: number }[], domain: [number, number], color: string, format: (v: number) => string): Lane => ({
    key,
    title,
    height: 40,
    read: (i) => (stats[i].avg === null ? t("timeline.notLogged") : `${format(stats[i].avg!)} (${n(stats[i].n)})`),
    draw: (x, w) =>
      stats.map((s, i) => {
        if (s.avg === null) return null;
        // A logged zero still shows as a sliver, unlike a gap.
        const h = Math.max(2, ((s.avg - domain[0]) / (domain[1] - domain[0])) * 38);
        return <rect key={i} x={x(i) + 0.5} y={40 - h} width={Math.max(1, w - 1)} height={h} rx={1.5} fill={color} />;
      }),
  });

  for (const b of data.behaviours.filter((b) => !b.archived)) {
    out.push(bars(b._id, t("timeline.behaviour", { name: b.name }), bucketStats(data.days, bins, { kind: "behaviour", id: b._id }), [0, 3], COLORS.behaviour, (v) => num(v, 1)));
  }

  const stool = bucketStats(data.days, bins, { kind: "stool" });
  out.push({
    key: "stool",
    title: t("timeline.stool"),
    height: 48,
    read: (i) => (stool[i].avg === null ? t("timeline.notLogged") : `${num(stool[i].avg!, 1)} (${n(stool[i].n)})`),
    draw: (x, w) => {
      const y = (v: number) => 4 + ((v - 1) / 6) * 40;
      return (
        <>
          <rect x={0} y={y(2)} width={x(bins.length)} height={y(3) - y(2)} fill="#10b981" opacity={0.18} />
          {stool.map((s, i) => s.avg !== null && <circle key={i} cx={x(i) + w / 2} cy={y(s.avg)} r={Math.min(3.5, Math.max(2, w / 2))} fill={COLORS.stool} />)}
        </>
      );
    },
  });

  const weight = bucketStats(data.days, bins, { kind: "weight" });
  const kgs = weight.flatMap((s) => (s.avg === null ? [] : [s.avg]));
  const lo = Math.min(...kgs) - 0.5;
  const hi = Math.max(...kgs) + 0.5;
  out.push({
    key: "weight",
    title: kgs.length ? `${t("timeline.weight")} (${num(Math.min(...kgs), 1)}–${num(Math.max(...kgs), 1)})` : t("timeline.weight"),
    height: 48,
    read: (i) => (weight[i].avg === null ? t("timeline.notLogged") : `${num(weight[i].avg!, 1)} kg (${n(weight[i].n)})`),
    draw: (x, w) => {
      const y = (v: number) => 44 - ((v - lo) / (hi - lo)) * 40;
      let last: number | null = null;
      return weight.map((s, i) => {
        if (s.avg === null) return null;
        const prev = last;
        last = i;
        return (
          <g key={i}>
            {/* No line across a long stretch without weighing. */}
            {prev !== null && joinsWeights(bins, prev, i) && <line x1={x(prev) + w / 2} y1={y(weight[prev].avg!)} x2={x(i) + w / 2} y2={y(s.avg)} stroke={COLORS.weight} strokeWidth={2} />}
            <circle cx={x(i) + w / 2} cy={y(s.avg)} r={3} fill={COLORS.weight} />
          </g>
        );
      });
    },
  });

  const kcal = bucketCalories(data.days, bins, data.today);
  const top = Math.max(1, ...kcal.map((s) => s.avg ?? 0));
  const calories = bars("calories", t("timeline.calories"), kcal, [0, top], COLORS.calories, (v) => `${num(v)} kcal`);
  out.push({ ...calories, read: (i) => calories.read(i) + (kcal[i].estimate ? `, ${t("timeline.estimate")}` : "") });

  const walking = bucketStats(data.days, bins, { kind: "walking" });
  out.push(bars("walking", t("timeline.walking"), walking, [0, Math.max(1, ...walking.map((s) => s.avg ?? 0))], COLORS.walking, (v) => `${num(v)} min`));

  // Two more lanes only for dogs whose breathing or pulse is counted.
  for (const r of RATES) {
    const stats = bucketStats(data.days, bins, { kind: r });
    if (stats.some((s) => s.n)) out.push(bars(r, t(`timeline.${r}`), stats, [0, Math.max(1, ...stats.map((s) => s.avg ?? 0))], COLORS[r], (v) => num(v)));
  }

  const overlaps = (p: { from: Day; to: Day }, b: Bucket) => p.from <= b.to && p.to >= b.from;
  const span = (p: { from: Day; to: Day }, x: (i: number) => number) => {
    const first = bins.findIndex((b) => overlaps(p, b));
    if (first < 0) return null;
    let last = first;
    while (last + 1 < bins.length && overlaps(p, bins[last + 1])) last++;
    return { x: x(first), width: x(last + 1) - x(first) };
  };
  const periodLane = (key: string, title: string, periods: Period[], color: string): Lane => ({
    key,
    title,
    height: 16,
    read: (i) =>
      periods
        .filter((p) => overlaps(p, bins[i]))
        .map((p) => [p.name, p.approximate && t("vetSummary.approxStart"), p.approximateEnd && t("vetSummary.approxEnd")].filter(Boolean).join(" "))
        .join(", ") || t("timeline.none"),
    draw: (x) =>
      periods.map((p, k) => {
        const s = span(p, x);
        return s && <rect key={k} x={s.x + 0.5} y={3} width={Math.max(2, s.width - 1)} height={10} rx={3} fill={color} opacity={k % 2 ? 0.6 : 1} />;
      }),
  });

  const food = foodPeriods(data.knownSwitches, mainFoodDays(data.entries, data.foodIndex, data.timeZone, data.today), from, data.today);
  out.push(periodLane("food", t("timeline.food"), food, COLORS.food));

  const meds = new Map<string, Period[]>();
  for (const p of data.periods) {
    if (p.to < from) continue;
    const name = p.deleted ? t("factor.deletedMed") : p.name;
    meds.set(p.medicationId, [...(meds.get(p.medicationId) ?? []), { name, from: p.from, to: p.to, approximate: p.approximate, approximateEnd: p.approximateEnd }]);
  }
  for (const [id, periods] of meds) out.push(periodLane(`med:${id}`, `${t("timeline.medication")}: ${periods[0].name}`, periods, COLORS.med));

  // Visits, symptoms and trials share one lane of markers; the readout names them.
  const marks: { day: Day; kind: "vet" | "symptom" | "trialStart" | "reintro" | "trialEnd"; text: string }[] = [];
  for (const e of data.entries) {
    if (e.type === "vet" || e.type === "symptom") marks.push({ day: dayOf(e.at, data.timeZone), kind: e.type, text: e.notes ?? "" });
  }
  for (const c of data.changes) {
    if (c.kind === "trialStart" || c.kind === "reintro" || c.kind === "trialEnd") marks.push({ day: c.day, kind: c.kind, text: ingredientList(c.ingredients ?? []) });
  }
  const trials = data.trials.map((x) => ({ from: x.start, to: x.endedOn ?? data.today }));
  const inBucket = (i: number) => marks.filter((m) => m.day >= bins[i].from && m.day <= bins[i].to);
  out.push({
    key: "events",
    title: t("timeline.events"),
    legend: `■ ${t("change.vet")} · ○ ${t("change.symptom")} · ▲ ${t("timeline.trialMark")}`,
    height: 22,
    read: (i) =>
      inBucket(i)
        .map((m) => [`${dayShort(m.day)} ${t(`change.${m.kind}`)}`, m.text].filter(Boolean).join(": "))
        .join("; ") || t("timeline.none"),
    draw: (x, w) => (
      <>
        {trials.map((p, k) => {
          const s = span(p, x);
          return s && <rect key={k} x={s.x} y={18} width={s.width} height={3} fill="var(--color-brand)" />;
        })}
        {marks.map((m, k) => {
          const i = bins.findIndex((b) => m.day >= b.from && m.day <= b.to);
          if (i < 0) return null;
          // Different kinds in one bucket sit side by side instead of hiding each other.
          const kinds = [...new Set(inBucket(i).map((o) => o.kind))];
          const shift = (kinds.indexOf(m.kind) - (kinds.length - 1) / 2) * 9;
          const cx = Math.max(5, Math.min(x(bins.length) - 5, x(i) + w / 2 + shift));
          // Shapes, not colours, tell the kinds apart.
          if (m.kind === "vet") return <rect key={k} x={cx - 4} y={4} width={8} height={8} fill="#ef4444" />;
          if (m.kind === "symptom") return <circle key={k} cx={cx} cy={8} r={4} fill="none" stroke="#f59e0b" strokeWidth={2} />;
          return <path key={k} d={`M${cx} 2 l5 9 h-10 z`} fill="var(--color-brand)" />;
        })}
      </>
    ),
  });
  return out;
}

function Lanes({ data, days }: { data: DogData; days: number | null }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [ref, width] = useWidth();

  // "All" starts at the first thing ever logged.
  const from = useMemo(() => {
    if (days !== null) return addDays(data.today, -(days - 1));
    return [...data.days.keys()].sort()[0] ?? data.today;
  }, [data, days]);
  const bins = useMemo(() => buckets(from, data.today), [from, data.today]);
  const [picked, setPicked] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const at = Math.min(picked ?? bins.length - 1, bins.length - 1);

  const lanes = useMemo(() => buildLanes(data, bins, from, t), [data, bins, from, t]);

  if (!data.days.size && !data.periods.length) return <p className="card p-4 text-sm text-muted">{t("timeline.empty", { name: dog.name })}</p>;

  const step = width / bins.length;
  const x = (i: number) => i * step;
  const bin = bins[at];
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    // A finger may be scrolling the page: move only on a tap or a sideways drag.
    if (e.pointerType === "touch") {
      const start = touch.current;
      if (e.type === "pointerdown") return void (touch.current = { x: e.clientX, y: e.clientY });
      if (!start) return;
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      if (e.type === "pointerup" ? dx > 8 || dy > 8 : dx <= 8 || dx <= dy) return;
    } else if (e.type === "pointerup") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (step) setPicked(Math.max(0, Math.min(bins.length - 1, Math.floor((e.clientX - r.left) / step))));
  };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - 4, PageUp: at + 4, Home: 0, End: bins.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setPicked(Math.max(0, Math.min(bins.length - 1, to)));
  };
  const period = t("timeline.period", { from: dayFull(bin.from), to: dayFull(bin.to) });

  return (
    <>
      <section className="card p-4">
        <p className="mb-2 text-sm font-bold" aria-hidden>{period}</p>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("timeline.scrubber")}
          aria-valuemin={0}
          aria-valuemax={bins.length - 1}
          aria-valuenow={at}
          aria-valuetext={period}
          className="cursor-crosshair select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand"
          // Vertical swipes still scroll the page.
          style={{ touchAction: "pan-y" }}
          onPointerDown={scrub}
          onPointerMove={scrub}
          onPointerUp={scrub}
          onPointerCancel={() => (touch.current = null)}
          onKeyDown={key}
        >
          <div ref={ref} className="space-y-2">
            {lanes.map((lane) => (
              <div key={lane.key}>
                <p className="break-words text-xs font-semibold text-muted">{lane.title}</p>
                {lane.legend && <p className="text-[11px] text-muted" aria-hidden>{lane.legend}</p>}
                <svg width={width} height={lane.height} className="block" role="img" aria-label={t("timeline.laneLabel", { name: lane.title })}>
                  <line x1={0} y1={lane.height - 0.5} x2={width} y2={lane.height - 0.5} stroke="var(--color-line)" />
                  {width > 0 && (
                    <>
                      <rect x={x(at)} y={0} width={Math.max(2, step)} height={lane.height} fill="var(--color-ink)" opacity={0.1} />
                      {lane.draw(x, step)}
                    </>
                  )}
                </svg>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>{dayFull(from)}</span>
            <span>{dayFull(data.today)}</span>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">{t("timeline.hint")}</p>
      </section>
      <section className="card p-4" aria-live="polite">
        <h2 className="font-bold">{period}</h2>
        <dl className="divide-y divide-line text-sm">
          {lanes.map((lane) => (
            <div key={lane.key} className="flex flex-wrap justify-between gap-x-3 py-1.5">
              <dt className="min-w-0 break-words text-muted">{lane.title}</dt>
              <dd className="min-w-0 break-words font-semibold tabular-nums">{lane.read(at)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
