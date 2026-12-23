/** Small charts for the health pages, drawn by hand so that the page stays light. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChangeEvent } from "../../lib/analysis/beforeAfter";
import { addDays, dayRange, diffDays, type Day } from "../../lib/analysis/dates";
import type { Connection } from "../../lib/analysis/links";
import { weeksOf, type TopicFacts, type Week, type WeightTopic } from "../../lib/analysis/topics";
import { weighDays } from "../../lib/analysis/weight";
import { useApp } from "../../lib/app";
import { dayLong, dayShort, num } from "../../lib/labels";
import { SUMMARY_DAYS } from "../../lib/analysis/thresholds";
import { spread, spreadCss } from "../../lib/spread";
import { sideOf, statusText, topicText, topicValue } from "../../lib/topicText";
import type { DogData } from "../../lib/useDogData";
import type { Topics } from "../../lib/useTopics";
import { goalOf, rangeText } from "./goal";

/** Top of a topic's chart; undefined takes it from the values. */
const MAX: Partial<Record<TopicFacts["kind"], number>> = { behaviour: 3, stool: 1, training: 1 };
const goalFor = (topic: TopicFacts) => (topic.kind === "food" ? topic.kcalGoal : undefined);
/** Shares rarely get near 100%, so half of that is enough for low ones. */
const topOf = (topic: TopicFacts, weeks: Week[]) => Math.max(MAX[topic.kind] === 1 ? 0.5 : (MAX[topic.kind] ?? 0), goalFor(topic) ?? 0, ...weeks.map((w) => w.value ?? 0)) || 1;
const read = (topic: TopicFacts, w: Week) => (w.value === null ? "–" : topicValue(topic.kind, w.value));

/** Twelve weeks at a glance, for a card that is one link and says the figures in words. The last four are what its number stands for. */
export function Mini({ stats, topic, className = "h-9" }: { stats: Topics; topic: TopicFacts; className?: string }) {
  const weeks = weeksOf(stats.input, topic, 12);
  if (topic.kind === "weight") return <MiniLine weeks={weeks} className={className} />;
  const top = topOf(topic, weeks);
  return (
    <span className={`flex items-end gap-[3px] ${className}`} aria-hidden>
      {weeks.map((w, i) => (
        <span key={w.from} className={`min-h-[3px] flex-1 rounded-t-[3px] ${w.value === null ? "bg-line" : i >= 8 ? "bg-brand" : "bg-brand/35"}`} style={{ height: `${w.value === null ? 0 : (w.value / top) * 100}%` }} />
      ))}
    </span>
  );
}

function MiniLine({ weeks, className }: { weeks: Week[]; className: string }) {
  const { dog } = useApp();
  const { minKg, maxKg } = goalOf(dog);
  const points = weeks.flatMap((w, i) => (w.value === null ? [] : [{ i, v: w.value }]));
  if (points.length < 2) return <span className={`block ${className}`} />;
  const goal = maxKg ?? minKg;
  const values = [...points.map((p) => p.v), ...(goal === undefined ? [] : [goal])];
  const [lo, hi] = [Math.min(...values) - 0.15, Math.max(...values) + 0.15];
  const x = (i: number) => 3 + (i / 11) * 114;
  const y = (v: number) => 34 - ((v - lo) / (hi - lo)) * 32;
  const [bandTop, bandEnd] = [maxKg === undefined ? 0 : y(maxKg), minKg === undefined || minKg <= lo ? 36 : y(minKg)];
  const last = points.at(-1)!;
  return (
    <svg viewBox="0 0 120 36" preserveAspectRatio="none" className={`block w-full overflow-visible ${className}`} aria-hidden>
      {goal !== undefined && bandEnd > bandTop && <rect x="0" width="120" y={bandTop} height={bandEnd - bandTop} className="fill-emerald-500/20" />}
      <polyline points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} fill="none" className="stroke-brand" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <line x1={x(last.i)} x2={x(last.i)} y1={y(last.v)} y2={y(last.v)} className="stroke-brand" strokeWidth="9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The weekly values large, with a tap on a week reading it out and numbered marks for changes. */
export function WeekChart({ stats, topic, n, changes }: { stats: Topics; topic: TopicFacts; n: number; changes: ChangeEvent[] }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const weeks = weeksOf(stats.input, topic, n);
  const [picked, setPicked] = useState<number | null>(null);
  const latest = weeks.findLastIndex((w) => w.value !== null);
  const sel = picked ?? (latest < 0 ? n - 1 : latest);
  const top = topOf(topic, weeks);
  const goal = goalFor(topic);
  const cur = weeks[sel];
  if (latest < 0) return <p className="text-sm text-muted">{statusText("noData")}</p>;
  const first = weeks[0].from;
  const at = changes.map((c) => (diffDays(first, c.day) / (n * 7)) * 100);
  const badges = spreadCss(at, 20);
  const span = (w: Week) => `${dayShort(w.from)} – ${dayShort(w.to)}`;
  return (
    <figure>
      <figcaption className="flex min-h-7 flex-wrap items-baseline gap-x-2" aria-live="polite">
        <span className="text-lg font-extrabold tabular-nums">{read(topic, cur)}</span>
        <span className="text-sm text-muted">{span(cur)}</span>
      </figcaption>
      <div className="relative mt-3 h-36">
        {changes.map((c, i) => (
          <span key={c.id} className="pointer-events-none absolute inset-0 z-10" aria-hidden>
            <span className="absolute -top-1 bottom-0 border-l-2 border-dashed border-ink/35" style={{ left: `${at[i]}%` }} />
            <span style={{ left: badges[i] }} className="absolute -ml-[9px] -top-3 grid size-5 place-items-center rounded-full bg-ink text-[11px] font-bold text-bg ring-2 ring-card">{i + 1}</span>
          </span>
        ))}
        {goal ? (
          <span className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ink/50" style={{ bottom: `${(goal / top) * 86}%` }}>
            <span className={`absolute -top-5 ${(at.at(-1) ?? 0) > 75 && (at[0] ?? 0) > 25 ? "left-0" : "right-0"} rounded bg-card/85 px-1 text-xs text-muted`}>{t("topics.goal", { goal: num(goal) })}</span>
          </span>
        ) : null}
        <div className="flex h-full items-end border-b border-line" role="group" aria-label={topicText(topic, dog.name).name}>
          {weeks.map((w, i) => (
            <button
              key={w.from}
              type="button"
              // One stop for the keyboard; the arrows move through the weeks.
              tabIndex={i === sel ? 0 : -1}
              aria-label={`${span(w)}: ${read(topic, w)}`}
              aria-pressed={i === sel}
              className="flex h-full min-w-0 flex-1 items-end px-0.5"
              onClick={() => setPicked(i)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(i)}
              onKeyDown={(e) => {
                const next = sel + (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0);
                if (next === sel || next < 0 || next >= n) return;
                e.preventDefault();
                setPicked(next);
                (e.currentTarget.parentElement!.children[next] as HTMLElement).focus();
              }}
            >
              <span className={`block w-full rounded-t-[4px] ${w.value === null ? "h-0.5 bg-line" : i === sel ? "min-h-[3px] bg-brand" : "min-h-[3px] bg-brand/40"}`} style={w.value === null ? undefined : { height: `${(w.value / top) * 86}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>{dayShort(first)}</span>
        <span>{t("health.today")}</span>
      </div>
    </figure>
  );
}

/** How far the current pace is drawn on, in days. */
const AHEAD_DAYS = 56;

/** Weigh-ins on the way to the goal, continued at the current pace. */
export function WeightLine({ data, topic, days, changes }: { data: DogData; topic: WeightTopic; days: number; changes: ChangeEvent[] }) {
  const { dog } = useApp();
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Day | null>(null);
  const v = topic.verdict;
  const from = addDays(data.today, -(days - 1));
  const list = weighDays(data.days, data.from).filter((w) => w.day >= from);
  if (list.length < 2) return <p className="text-sm text-muted">{t("topics.weight.chartLater")}</p>;
  const latest = list.at(-1)!;
  const ahead = v.perWeekKg === null || v.etaDays === null || v.overAYear ? 0 : Math.min(v.etaDays, AHEAD_DAYS);
  const end = ahead && v.currentKg !== null ? v.currentKg + (v.perWeekKg! * ahead) / 7 : null;
  const goal = goalOf(dog);
  const { minKg: min, maxKg: max } = goal;
  const edge = v.position === "above" ? max : v.position === "below" ? min : undefined;
  const values = [...list.map((w) => w.kg), ...(end === null ? [] : [end]), ...(edge === undefined ? [] : [edge])];
  // Some of the goal's band stays in view, so its label has room.
  const [lo, hi] = [Math.min(...values) - (v.position === "above" ? 0.7 : 0.3), Math.max(...values) + (v.position === "below" ? 0.7 : 0.3)];
  const [W, h, roof] = changes.length ? [340, 176, 24] : [340, 150, 10];
  const span = Math.max(1, diffDays(from, latest.day) + Math.max(ahead, diffDays(latest.day, data.today)));
  const x = (d: Day) => 8 + (diffDays(from, d) / span) * (W - 16);
  const y = (kg: number) => roof + ((hi - kg) / (hi - lo)) * (h - 22 - roof);
  const cur = list.find((w) => w.day === picked) ?? latest;
  const badges = spread(changes.map((c) => x(c.day)), 20, W - 10);
  const [bandTop, bandEnd] = [y(Math.min(hi, max ?? hi)), y(Math.max(lo, min ?? lo))];
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-2" aria-live="polite">
        <span className="text-lg font-extrabold tabular-nums">{num(cur.kg, 1)} kg</span>
        <span className="text-sm text-muted">{dayLong(cur.day)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${h}`} className="mt-1 block w-full" role="img" aria-label={list.map((w) => `${dayShort(w.day)}: ${num(w.kg, 1)} kg`).join(", ")}>
        {(min !== undefined || max !== undefined) && bandEnd > bandTop && (
          <>
            <rect x="0" width={W} y={bandTop} height={bandEnd - bandTop} className="fill-emerald-500/15" />
            <text x="8" y={bandTop + 14} className="fill-emerald-700 text-[11px] font-semibold dark:fill-emerald-300">{t("topics.goal", { goal: rangeText(goal) })}</text>
          </>
        )}
        <line x1="0" x2={W} y1={h - 20} y2={h - 20} className="stroke-line" />
        {changes.map((c, i) => (
          <g key={c.id} aria-hidden>
            <line x1={x(c.day)} x2={x(c.day)} y1="18" y2={h - 20} className="stroke-ink/35" strokeWidth="1.5" strokeDasharray="4 4" />
            <circle cx={badges[i]} cy="10" r="9.5" className="fill-ink stroke-card" strokeWidth="1.5" />
            <text x={badges[i]} y="14" textAnchor="middle" className="fill-bg text-[11px] font-bold">{i + 1}</text>
          </g>
        ))}
        {end !== null && <line x1={x(latest.day)} y1={y(v.currentKg!)} x2={x(addDays(latest.day, ahead))} y2={y(end)} className="stroke-brand" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />}
        <polyline points={list.map((w) => `${x(w.day)},${y(w.kg)}`).join(" ")} fill="none" className="stroke-brand" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {list.map((w) => (
          <g key={w.day} onClick={() => setPicked(w.day)} onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(w.day)}>
            <circle cx={x(w.day)} cy={y(w.kg)} r="13" fill="transparent" />
            <circle cx={x(w.day)} cy={y(w.kg)} r={w === cur ? 5.5 : 3.5} className="fill-brand stroke-card" strokeWidth="2" />
          </g>
        ))}
        <text x="0" y={h - 5} className="fill-muted text-[11px]">{dayShort(from)}</text>
        <text x={Math.min(W - 2, x(data.today) + 14)} y={h - 5} textAnchor="end" className="fill-muted text-[11px]">{t("health.today")}</text>
        {ahead > 14 && <text x={W} y={h - 5} textAnchor="end" className="fill-muted text-[11px]">{dayShort(addDays(latest.day, ahead))}</text>}
      </svg>
    </figure>
  );
}

const STOOL = { firm: "bg-emerald-500", loose: "bg-orange-400", warn: "bg-red-600", none: "bg-line" };

/** One square per day of the last four weeks: firm, loose, or a warning sign. `small` fits a card that is one link. */
export function StoolStrip({ data, small }: { data: DogData; small?: boolean }) {
  const { t } = useTranslation();
  const list = dayRange(addDays(data.today, -(SUMMARY_DAYS - 1)), data.today).map((day) => {
    const d = data.days.get(day);
    return { day, state: d?.warnings ? "warn" : !d?.stool ? "none" : d.stool.loose ? "loose" : "firm" } as const;
  });
  const name = (s: keyof typeof STOOL) => (s === "none" ? "–" : t(`topics.stool.strip.${s}`));
  const used = (["firm", "loose", "warn"] as const).filter((s) => list.some((d) => d.state === s));
  if (!small && !used.length) return null;
  return (
    <span className="block" aria-hidden={small}>
      <span className={`grid gap-1 ${small ? "grid-cols-7" : "grid-cols-[repeat(14,minmax(0,1fr))]"}`} role="img" aria-label={list.map((d) => `${dayShort(d.day)}: ${name(d.state)}`).join(", ")}>
        {list.map((d) => (
          <span key={d.day} title={small ? undefined : `${dayLong(d.day)}: ${name(d.state)}`} className={`grid ${small ? "h-4.5" : "aspect-square"} place-items-center rounded-md text-xs font-extrabold text-white ${STOOL[d.state]}`}>
            {d.state === "warn" ? "!" : d.state === "loose" ? <span className="h-0.5 w-1/2 rounded bg-white" /> : null}
          </span>
        ))}
      </span>
      <span className={`mt-1.5 flex flex-wrap text-xs text-muted ${small ? "gap-x-2" : "gap-x-3"}`}>
        {used.map((s) => (
          <span key={s} className="flex items-center gap-1"><span className={`size-2.5 rounded-sm ${STOOL[s]}`} aria-hidden />{name(s)}</span>
        ))}
      </span>
    </span>
  );
}

/** Days with something eaten against days without it. */
export function Versus({ link }: { link: Connection }) {
  const { t } = useTranslation();
  return (
    <span className="block space-y-1.5">
      {(["with", "without"] as const).map((side) => {
        const { share, text } = sideOf(link, side);
        return (
          <span key={side} className="grid grid-cols-[3.5rem_1fr_2.5rem_4.5rem] items-center gap-2 text-sm max-[17rem]:grid-cols-2">
            <span className="text-muted">{t(`connections.${side}`)}</span>
            <span className="h-3 overflow-hidden rounded-full bg-line" aria-hidden><span className={`block h-full rounded-full ${side === "with" ? "bg-brand" : "bg-brand/40"}`} style={{ width: `${Math.max(3, share * 100)}%` }} /></span>
            <span className="text-right font-extrabold tabular-nums">{text}</span>
            <span className="text-right text-xs text-muted">{t("compare.days", { count: link[side].n })}</span>
          </span>
        );
      })}
    </span>
  );
}
