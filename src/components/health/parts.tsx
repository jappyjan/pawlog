/** The sections of a topic's page. */
import { ArrowRight, Plus } from "lucide-react";
import { useQuery } from "convex/react";
import { useTranslation } from "react-i18next";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import type { ChangeEvent } from "../../lib/analysis/beforeAfter";
import { dayOf } from "../../lib/analysis/dates";
import type { Connection } from "../../lib/analysis/links";
import { aroundChange, type TopicFacts, type TopicKind } from "../../lib/analysis/topics";
import { useApp } from "../../lib/app";
import { RATES, SIGNS } from "../../lib/analysis/vitals";
import { severityLabel, severityMeta } from "../../lib/behaviours";
import { compareLink } from "../../lib/compareLink";
import { describe, eventLabel, type EventType } from "../../lib/events";
import { whenLabel } from "../../lib/format";
import { dayFull } from "../../lib/labels";
import { aroundText, certainty, changeName, connectionName } from "../../lib/topicText";
import { resultLabel, resultMeta } from "../../lib/training";
import type { DogData } from "../../lib/useDogData";
import { useHouseholdDay } from "../../lib/useDogData";
import { useLogger } from "../../lib/useLogger";
import type { Topics } from "../../lib/useTopics";
import type { Tracked } from "../../lib/useTracked";
import { vitalsText } from "../../lib/vitals";
import { ResultButtons, SeverityButtons } from "../entry/RateButtons";
import { More } from "./cards";
import { Versus } from "./charts";

/** What is logged for a topic that has events. */
const EVENTS: Partial<Record<TopicKind, EventType>> = { stool: "poop", weight: "weight", food: "meal", walking: "walk", breathing: "vitals", pulse: "vitals", signs: "vitals" };

/** The next entry can be made right where its result shows. */
export function LogNow({ topic, tracked, onLog }: { topic: TopicFacts; tracked: Tracked; onLog: (t: EventType) => void }) {
  const { t } = useTranslation();
  const logger = useLogger();
  const { timeZone, today } = useHouseholdDay();
  const event = EVENTS[topic.kind];
  if (event) return <button type="button" className="btn-soft w-full py-3" onClick={() => onLog(event)}><Plus className="size-4" /> {t("health.logNow")}</button>;
  const behaviour = tracked.watched.find((b) => b._id === topic.id);
  const command = tracked.trained.find((c) => c._id === topic.id);
  const last = tracked.ratingsOf(topic.id).at(-1);
  const rated = last && dayOf(last.at, timeZone) === today ? last.severity : null;
  return (
    <section className="card space-y-2 p-4">
      <h2 className="text-sm font-bold text-muted">{t(behaviour ? "health.todayHow" : "health.justPractised")}</h2>
      {behaviour && <SeverityButtons name={behaviour.name} value={rated} onPick={(s) => void logger.behaviour(behaviour, s)} />}
      {/* Another tap adds an entry, it does not correct the one shown. */}
      {rated !== null && <p className="text-xs text-muted">{t("behaviours.hint")}</p>}
      {command && <ResultButtons name={command.name} onPick={(r) => void logger.trainingWithUndo(command, r)} />}
    </section>
  );
}

/** The changes marked in the chart above, each with the topic before and after it. */
export function DidItHelp({ stats, topic, changes }: { stats: Topics; topic: TopicFacts; changes: ChangeEvent[] }) {
  const { t } = useTranslation();
  // The latest one that page can compare.
  const latest = changes.findLast((c) => c.kind !== "medEnd" && c.kind !== "trialEnd");
  return (
    <div>
      {changes.length > 0 && (
        <>
          <h2 className="text-sm font-bold text-muted">{t("changed.title")}</h2>
          <p className="text-xs text-muted">{t("changed.hint")}</p>
          <ol className="mt-1 divide-y divide-line">
            {changes.map((c, i) => {
              const around = aroundChange(stats.input, topic, c.day);
              const r = around && aroundText(topic.kind, around);
              const good = around?.change === "better" ? "text-emerald-700 dark:text-emerald-300" : around?.change === "worse" ? "text-red-700 dark:text-red-300" : "text-muted";
              return (
                <li key={c.id} className="flex items-center gap-2.5 py-2 text-sm">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-bg" aria-hidden>{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block break-words font-semibold leading-tight">{changeName(c, stats.data.trials)}</span><span className="text-xs text-muted">{c.approximate ? t("compare.approx", { date: dayFull(c.day) }) : dayFull(c.day)}</span></span>
                  {r && "why" in r && <span className="max-w-24 shrink-0 text-right text-xs text-muted">{r.why}</span>}
                  {r && "word" in r && (
                    <span className="shrink-0 text-right leading-tight">
                      <span className="flex items-center justify-end gap-1 font-bold tabular-nums">{r.before} <ArrowRight className="size-3.5 text-muted" aria-hidden /> {r.after}</span>
                      <span className={`text-xs font-semibold ${good}`}>{r.word}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
      <More to={compareLink(latest?.id)}>{t("changed.compare")}</More>
    </div>
  );
}

/** The strongest things that go with better or worse days. */
export function LinkRows({ links, data }: { links: Connection[]; data: DogData }) {
  const { t } = useTranslation();
  const shown = links.slice(0, 3);
  return (
    <>
      {shown.map((l) => (
        <div key={`${l.factor.kind}:${l.factor.id}`} className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <h3 className="min-w-0 break-words font-semibold">{connectionName(l, data)}</h3>
            <span className={`text-xs font-semibold ${l.worse ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>{t(l.worse ? "connections.worse" : "connections.better")}</span>
          </div>
          <Versus link={l} />
          <p className="text-xs text-muted">{certainty(l)}</p>
        </div>
      ))}
      {shown.some((l) => l.factor.kind === "medication") && <p className="text-xs text-muted">{t("agree.med")}</p>}
    </>
  );
}

export function Recent({ topic, tracked }: { topic: TopicFacts; tracked: Tracked }) {
  const { t } = useTranslation();
  const { dog } = useApp();
  const event = EVENTS[topic.kind];
  // Poops are also logged with a walk, so the last walks are looked through as well.
  const poop = event === "poop";
  // A health check may leave out what this topic is about, and hold a lot that it is not about.
  const parts = topic.kind === "signs" ? SIGNS : RATES.filter((r) => r === topic.kind);
  const partOf = (e: Doc<"events">) => vitalsText(Object.fromEntries(parts.flatMap((p) => (e.vitals?.[p] === undefined ? [] : [[p, e.vitals[p]]]))));
  const page = useQuery(api.events.list, event ? { dogId: dog._id, type: poop ? undefined : event, paginationOpts: { numItems: poop ? 60 : event === "vitals" ? 20 : 5, cursor: null } } : "skip");
  let rows: { id: string; at: number; text: string }[];
  let only: string;
  switch (topic.kind) {
    case "behaviour":
      only = "?only=behaviour";
      rows = tracked.ratingsOf(topic.id).slice(-5).map((l) => ({ id: l._id, at: l.at, text: [`${severityMeta[l.severity].emoji} ${severityLabel(l.severity)}`, l.notes].filter(Boolean).join(" · ") }));
      break;
    case "training":
      only = "?only=training";
      rows = tracked.triesOf(topic.id).slice(-5).map((l) => ({ id: l._id, at: l.at, text: `${resultMeta[l.result].emoji} ${resultLabel(l.result)}` }));
      break;
    default:
      only = poop ? "" : `?only=${event}`;
      rows = (page?.page ?? []).filter((e) => (event === "vitals" ? partOf(e) : !poop || e.type === "poop" || e.poop)).toReversed().map((e) => ({ id: e._id, at: e.at, text: (event === "vitals" ? partOf(e) : describe(e)) || eventLabel(e) }));
  }
  if (!rows.length) return null;
  return (
    <section className="card p-4">
      <h2 className="font-bold">{t("health.latest")}</h2>
      <ul className="divide-y divide-line">
        {rows.slice(-5).reverse().map((r) => (
          <li key={r.id} className="flex flex-wrap justify-between gap-x-3 py-2 text-sm"><span className="min-w-0 break-words font-semibold">{r.text}</span><span className="shrink-0 text-muted">{whenLabel(r.at)}</span></li>
        ))}
      </ul>
      <More to={`/history${only}`}>{t("health.seeAll")}</More>
    </section>
  );
}
